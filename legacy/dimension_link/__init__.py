# SPDX-License-Identifier: MIT
# Host adapter only: KiCad's in-process ActionPlugin/wx host loads Python modules.
# Constraint solving, IPC, persistence and undo orchestration live in TypeScript.
import json
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import signal
import tempfile
import pcbnew
import wx
import gc

# KiCad deletes modules before importing them again. Retire live objects from
# previous module dictionaries, including older adapter versions.
for _old in gc.get_objects():
    if isinstance(_old, wx.EventFilter) and type(_old).__module__ == __name__:
        _prior = type(_old).FilterEvent.__globals__
        if _prior.get("__file__") != __file__ or _prior.get("_retired", False):
            continue
        _prior["_retired"] = True
        _prior["_pick_window"] = None
        _prior_timer = _prior.get("_timer")
        if _prior_timer:
            _prior_timer.Stop()
            wx.GetApp().Unbind(wx.EVT_TIMER, source=_prior_timer, handler=_prior.get("_tick"))
        wx.EvtHandler.RemoveFilter(_old)
for _name in ("_old", "_prior", "_prior_timer"):
    globals().pop(_name, None)
_retired = False
_adapter_digest = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()

_windows = sys.platform == "win32"
_root = (Path(os.environ.get("LOCALAPPDATA", str(Path.home() / "AppData" / "Local"))) / "Dimension Link" / "runtime") if _windows else (Path.home() / "Library" / "Application Support" / "Dimension Link" / "runtime")
_exe = _root / ("dimension-link.exe" if _windows else "dimension-link")
_user_key = os.environ.get("USERNAME", "current-user") if _windows else str(os.getuid())
_notice = Path(tempfile.gettempdir()) / ("dimension-link-" + _user_key) / ("notice-" + str(os.getpid()) + ".json")
_last_notice = ""
_ticks = 0
_prime_reset_id = int(wx.NewIdRef())
_pick_window = None
_pick_count = 0
_left_held = False
_linked_move_process = None
_linked_move_finishing = False
_diagnostic = _notice.with_name("status-" + str(os.getpid()) + ".json")

def _report(state, target=None):
    try:
        _diagnostic.parent.mkdir(mode=0o700, exist_ok=True)
        active = [x.FilterEvent.__globals__ for x in gc.get_objects() if isinstance(x, wx.EventFilter) and type(x).__module__ == __name__ and not x.FilterEvent.__globals__.get("_retired", False)]
        _diagnostic.write_text(json.dumps({"state": state, "adapter_sha256": _adapter_digest, "active_filters": len(active), "active_timers": sum(1 for g in active if g.get("_timer") and g["_timer"].IsRunning()), "count": _pick_count, "canvas": _pick_window.GetName() if _pick_window else None, "target": target.GetName() if isinstance(target, wx.Window) else None}))
    except (OSError, RuntimeError):
        pass

def _canvas():
    focus = wx.Window.FindFocus()
    frame = wx.GetTopLevelParent(focus) if focus else wx.GetApp().GetTopWindow()
    if not frame:
        return None
    gal = wx.Window.FindWindowByName("GLCanvas", frame)
    return gal.GetParent() if gal else None

def _picker_ready(process, target, attempts=0):
    global _pick_window, _pick_count, _left_held
    if _retired:
        return
    if process.poll() is None:
        if attempts < 1000:
            wx.CallLater(10, _picker_ready, process, target, attempts + 1)
        return
    if process.returncode:
        wx.MessageBox("Cannot start Constrain Distance. Enable the KiCad API and return to the PCB canvas before trying again.", "Dimension Link", wx.OK | wx.ICON_WARNING)
        return
    if not target:
        _launch("--cancel")
        return
    target.SetFocus()
    # RunAction primes the native drawing tool at its OLD cursor position.
    # Reset that primed origin, retaining the drawing tool for the first real click.
    event = wx.KeyEvent(wx.EVT_CHAR_HOOK.typeId)
    event.SetKeyCode(wx.WXK_ESCAPE)
    event.SetId(_prime_reset_id)
    event.SetEventObject(target)
    wx.PostEvent(target, event)
    _pick_window = target
    _pick_count = 0
    _left_held = False
    _report("ready", target)

def _socket():
    if os.environ.get("KICAD_API_SOCKET"):
        return os.environ["KICAD_API_SOCKET"]
    base = Path("/tmp" if sys.platform == "darwin" else tempfile.gettempdir()) / "kicad"
    own = base / ("api-" + str(os.getpid()) + ".sock")
    # NNG on Windows creates a named pipe, not a socket file in TEMP.
    own_exists = os.path.exists("\\\\.\\pipe\\" + str(own)) if _windows else own.exists()
    return own if own_exists else base / "api.sock"

def _close(event):
    if _windows:
        # The worker exits after API disconnect + host liveness failure. Avoid
        # Unix ps and PID-only termination, which could target a reused PID.
        event.Skip()
        return
    # Stop polling before KiCad shuts down its API event loop.
    key = hashlib.sha256(str(_socket()).encode()).hexdigest()[:24]
    file = _notice.parent / (key + ".sock.pid")
    try:
        pid = int(file.read_text())
        command = subprocess.check_output(["/bin/ps", "-p", str(pid), "-o", "comm="], text=True).strip()
        if command == str(_exe):
            os.kill(pid, signal.SIGTERM)
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    event.Skip()

class _Events(wx.EventFilter):
    def FilterEvent(self, event):
        global _pick_window, _pick_count, _left_held, _linked_move_process, _linked_move_finishing
        if isinstance(event, wx.KeyEvent) and event.GetEventType() == wx.EVT_CHAR_HOOK.typeId and event.GetKeyCode() == ord("M") and not event.HasAnyModifiers() and not _pick_window:
            canvas = _canvas()
            focus = wx.Window.FindFocus()
            selected = list(pcbnew.GetCurrentSelection())
            if canvas and focus and (focus == canvas or canvas.IsDescendant(focus)) and selected and all(isinstance(item, pcbnew.FOOTPRINT) for item in selected):
                if not event.IsAutoRepeat():
                    _linked_move_process = _launch("--move-linked")
                    _linked_move_finishing = False
                return wx.EventFilter.Event_Processed
        if isinstance(event, wx.KeyEvent) and event.GetKeyCode() == wx.WXK_ESCAPE and event.GetId() != _prime_reset_id:
            _pick_window = None
            _left_held = False
            _launch("--cancel")
        elif isinstance(event, wx.MouseEvent) and _pick_window and isinstance(event.GetEventObject(), wx.Window) and (_pick_window == event.GetEventObject() or _pick_window.IsDescendant(event.GetEventObject())):
            # Own the button pair: KiCad's native cursor-click action uses its
            # snapped canvas position without depending on global button state.
            if event.LeftDown() or event.LeftDClick():
                _pick_window.SetFocus()
                _left_held = True
                _report("down", event.GetEventObject())
                return wx.EventFilter.Event_Processed
            if event.LeftUp() and _left_held:
                _pick_window.SetFocus()
                _left_held = False
                click = wx.KeyEvent(wx.EVT_CHAR_HOOK.typeId)
                click.SetKeyCode(wx.WXK_RETURN)
                click.SetEventObject(_pick_window)
                wx.PostEvent(_pick_window, click)
                _pick_count += 1
                _report("picked", event.GetEventObject())
                if _pick_count == 2:
                    _pick_window = None
                return wx.EventFilter.Event_Processed
        elif event.GetEventType() == wx.EVT_CLOSE.typeId and isinstance(event.GetEventObject(), wx.Frame):
            _close(event)
        return wx.EventFilter.Event_Skip

def _launch(mode, extra=()):
    if _retired:
        return
    board = pcbnew.GetBoard()
    if not board or not board.GetFileName() or not _exe.is_file():
        return
    socket = _socket()
    return subprocess.Popen([str(_exe), mode, "--socket", str(socket), "--expected-board", board.GetFileName(), "--host-pid", str(os.getpid())] + list(extra), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW if _windows else 0)

def _perpendicular_dialog():
    board = pcbnew.GetBoard()
    if not board or not board.GetFileName():
        return
    try:
        data = json.loads(Path(board.GetFileName() + ".dimension-link-direct.json").read_text(encoding="utf-8"))
        drawings = {item.m_Uuid.AsString() for item in board.GetDrawings()}
        refs = {item.m_Uuid.AsString(): item.GetReference() for item in board.GetFootprints()}
        links = [link for link in data["links"] if link.get("kind", "distance") == "distance" and link["id"] in drawings]
        choices = ["%s → %s (%s)" % (refs.get(link["a"].get("owner"), "Fixed point"), refs.get(link["b"].get("owner"), "Fixed point"), link["id"][:8]) for link in links]
    except (OSError, ValueError, KeyError):
        links, choices = [], []
    if len(links) < 2:
        wx.MessageBox("Create at least two driving distance dimensions first.", "Dimension Link", wx.OK | wx.ICON_INFORMATION)
        return
    dialog = wx.MultiChoiceDialog(None, "Choose exactly two driving lines to keep at 90°.", "Constrain Perpendicular", choices)
    try:
        if dialog.ShowModal() == wx.ID_OK:
            selected = dialog.GetSelections()
            if len(selected) != 2:
                wx.MessageBox("Choose exactly two driving lines.", "Dimension Link", wx.OK | wx.ICON_WARNING)
                return
            _launch("--perpendicular", ["--dimensions", json.dumps([links[i]["id"] for i in selected])])
    finally:
        dialog.Destroy()

def _tick(event):
    global _last_notice, _ticks, _linked_move_process, _linked_move_finishing
    if _retired:
        return
    _ticks += 1
    if _linked_move_process and _linked_move_process.poll() is not None:
        if (_linked_move_finishing and _linked_move_process.returncode == 0) or (not _linked_move_finishing and _linked_move_process.returncode != 0):
            _linked_move_process = None
        elif not any(item.IsMoving() for item in pcbnew.GetCurrentSelection()):
            _linked_move_process = _launch("--finish-linked")
            _linked_move_finishing = True
    if _ticks % 100 == 1:
        _launch("--watch")
    try:
        data = json.loads(_notice.read_text(encoding="utf-8"))
        board = pcbnew.GetBoard()
        if data["id"] != _last_notice and board and data["board"] == board.GetFileName():
            _last_notice = data["id"]
            wx.MessageBox(data["message"], "Dimension Link", wx.OK | wx.ICON_WARNING)
    except (OSError, ValueError, KeyError):
        pass

class DimensionLink(pcbnew.ActionPlugin):
    mode = "add"
    title = "Constrain Distance"
    icon = "dimension"
    tooltip = "Pick two footprint or pad points, then edit the native dimension Value."
    def defaults(self):
        self.name = self.title
        self.category = "Modify PCB"
        self.description = self.title + ": " + self.tooltip
        self.show_toolbar_button = True
        self.icon_file_name = str(_root / "icons" / (self.icon + "-light-24.png"))
        self.dark_icon_file_name = str(_root / "icons" / (self.icon + "-dark-24.png"))

    def Run(self):
        if self.mode == "perpendicular":
            _perpendicular_dialog()
            return
        target = _canvas()
        _report("starting", target)
        if not target:
            wx.MessageBox("Open the PCB canvas before starting Constrain Distance.", "Dimension Link", wx.OK | wx.ICON_WARNING)
            return
        target.SetFocus()
        process = _launch("--" + self.mode)
        if process:
            wx.CallLater(10, _picker_ready, process, target)

DimensionLink().register()
class Horizontal(DimensionLink):
    mode = "horizontal"
    title = "Constrain Horizontal"
    icon = "horizontal"
    tooltip = "Pick two anchors to keep them at the same Y coordinate."
class Vertical(DimensionLink):
    mode = "vertical"
    title = "Constrain Vertical"
    icon = "vertical"
    tooltip = "Pick two anchors to keep them at the same X coordinate."
class Perpendicular(DimensionLink):
    mode = "perpendicular"
    title = "Constrain Perpendicular"
    icon = "perpendicular"
    tooltip = "Choose two driving distance lines to keep them at 90 degrees."
Horizontal().register()
Vertical().register()
Perpendicular().register()
_events = _Events()
wx.EvtHandler.AddFilter(_events)
_timer = wx.Timer(wx.GetApp())
wx.GetApp().Bind(wx.EVT_TIMER, _tick, _timer)
_timer.Start(100)
_report("loaded")
