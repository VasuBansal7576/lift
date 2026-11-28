#!/usr/bin/env python3
"""One owned POSIX terminal. JSON lines in/out; no terminal/session discovery."""
import base64
import fcntl
import json
import os
import pty
import select
import signal
import struct
import sys
import termios

pid, master = pty.fork()
if pid == 0:
    os.environ.update(PS1="$ ", TERM="xterm-256color", HISTFILE="/dev/null", BASH_SILENCE_DEPRECATION_WARNING="1")
    if len(sys.argv) > 1:
        os.execvp(sys.argv[1], sys.argv[1:])
    os.execv("/bin/bash", ["bash", "--noprofile", "--norc", "-i"])
fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack("HHHH", 34, 112, 0, 0))

def stop(*_):
    try:
        os.killpg(pid, signal.SIGTERM)
    except OSError:
        pass
    try:
        os.close(master)
    except OSError:
        pass
    try:
        _, status = os.waitpid(pid, 0)
        sys.exit(os.waitstatus_to_exitcode(status))
    except ChildProcessError:
        sys.exit(0)

signal.signal(signal.SIGTERM, stop)
try:
    while True:
        ready, _, _ = select.select([master, sys.stdin], [], [])
        if master in ready:
            try:
                data = os.read(master, 65536)
            except OSError:
                break
            if not data:
                break
            print(json.dumps({"output": base64.b64encode(data).decode()}), flush=True)
        if sys.stdin in ready:
            line = sys.stdin.readline()
            if not line:
                break
            os.write(master, base64.b64decode(json.loads(line)["input"]))
finally:
    stop()
