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

# KiCad reloads this module in place when Refresh Plugins is chosen.
if "_timer" in globals():
    _timer.Stop()
    wx.GetApp().Unbind(wx.EVT_TIMER, source=_timer, handler=_tick)
if "_events" in globals():
    wx.EvtHandler.RemoveFilter(_events)

_root = Path(__file__).resolve().parents[3] / "plugins" / "org.dimensionlink.kicad"
_exe = _root / "dimension-link"
_notice = Path(tempfile.gettempdir()) / ("dimension-link-" + str(os.getuid())) / ("notice-" + str(os.getpid()) + ".json")
_last_notice = ""
_ticks = 0
_prime_reset_id = int(wx.NewIdRef())
_pick_window = None
_pick_count = 0
_left_held = False

def _picker_ready(process, attempts=0):
    global _pick_window, _pick_count, _left_held
    if process.poll() is None:
        if attempts < 1000:
            wx.CallLater(10, _picker_ready, process, attempts + 1)
        return
    if process.returncode:
        wx.MessageBox("Cannot start Constrain Distance. Enable the KiCad API and return to the PCB canvas before trying again.", "Dimension Link", wx.OK | wx.ICON_WARNING)
        return
    target = wx.Window.FindFocus()
    if not target:
        _launch("--cancel")
        return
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

def _socket():
    base = Path("/tmp" if sys.platform == "darwin" else tempfile.gettempdir()) / "kicad"
    own = base / ("api-" + str(os.getpid()) + ".sock")
    return own if own.exists() else base / "api.sock"

def _close(event):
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
        global _pick_window, _pick_count, _left_held
        if isinstance(event, wx.KeyEvent) and event.GetKeyCode() == wx.WXK_ESCAPE and event.GetId() != _prime_reset_id:
            _pick_window = None
            _left_held = False
            _launch("--cancel")
        elif isinstance(event, wx.MouseEvent) and _pick_window and isinstance(event.GetEventObject(), wx.Window) and (_pick_window == event.GetEventObject() or _pick_window.IsDescendant(event.GetEventObject())):
            # Own the button pair: KiCad's native cursor-click action uses its
            # snapped canvas position without depending on global button state.
            if event.LeftDown() or event.LeftDClick():
                _left_held = True
                return wx.EventFilter.Event_Processed
            if event.LeftUp() and _left_held:
                _left_held = False
                click = wx.KeyEvent(wx.EVT_CHAR_HOOK.typeId)
                click.SetKeyCode(wx.WXK_RETURN)
                click.SetEventObject(_pick_window)
                wx.PostEvent(_pick_window, click)
                _pick_count += 1
                if _pick_count == 2:
                    _pick_window = None
                return wx.EventFilter.Event_Processed
        elif event.GetEventType() == wx.EVT_CLOSE.typeId and isinstance(event.GetEventObject(), wx.Frame):
            _close(event)
        return wx.EventFilter.Event_Skip

def _launch(mode):
    board = pcbnew.GetBoard()
    if not board or not board.GetFileName() or not _exe.is_file():
        return
    socket = _socket()
    return subprocess.Popen([str(_exe), mode, "--socket", str(socket), "--expected-board", board.GetFileName(), "--host-pid", str(os.getpid())], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

def _tick(event):
    global _last_notice, _ticks
    _ticks += 1
    if _ticks % 10 == 1:
        _launch("--watch")
    try:
        data = json.loads(_notice.read_text())
        board = pcbnew.GetBoard()
        if data["id"] != _last_notice and board and data["board"] == board.GetFileName():
            _last_notice = data["id"]
            wx.MessageBox(data["message"], "Dimension Link", wx.OK | wx.ICON_WARNING)
    except (OSError, ValueError, KeyError):
        pass

class DimensionLink(pcbnew.ActionPlugin):
    def defaults(self):
        self.name = "Constrain Distance"
        self.category = "Modify PCB"
        self.description = "Pick two footprint or pad points, then edit the native dimension Value."
        self.show_toolbar_button = True
        self.icon_file = str(_root / "icons" / "dimension-light-24.png")
        self.dark_icon_file = str(_root / "icons" / "dimension-dark-24.png")

    def Run(self):
        process = _launch("--add")
        if process:
            wx.CallLater(10, _picker_ready, process)

DimensionLink().register()
_events = _Events()
wx.EvtHandler.AddFilter(_events)
_timer = wx.Timer(wx.GetApp())
wx.GetApp().Bind(wx.EVT_TIMER, _tick, _timer)
_timer.Start(1000)
