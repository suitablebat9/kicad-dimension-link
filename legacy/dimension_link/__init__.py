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

_root = Path(__file__).resolve().parents[3] / "plugins" / "org.dimensionlink.kicad"
_exe = _root / "dimension-link"
_notice = Path(tempfile.gettempdir()) / ("dimension-link-" + str(os.getuid())) / ("notice-" + str(os.getpid()) + ".json")
_last_notice = ""
_ticks = 0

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
        if isinstance(event, wx.KeyEvent) and event.GetKeyCode() == wx.WXK_ESCAPE:
            _launch("--cancel")
        elif event.GetEventType() == wx.EVT_CLOSE.typeId and isinstance(event.GetEventObject(), wx.Frame):
            _close(event)
        return wx.EventFilter.Event_Skip

def _launch(mode):
    board = pcbnew.GetBoard()
    if not board or not board.GetFileName() or not _exe.is_file():
        return
    socket = _socket()
    subprocess.Popen([str(_exe), mode, "--socket", str(socket), "--expected-board", board.GetFileName(), "--host-pid", str(os.getpid())], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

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
        _launch("--add")

DimensionLink().register()
_events = _Events()
wx.EvtHandler.AddFilter(_events)
_timer = wx.Timer(wx.GetApp())
wx.GetApp().Bind(wx.EVT_TIMER, _tick, _timer)
_timer.Start(1000)
