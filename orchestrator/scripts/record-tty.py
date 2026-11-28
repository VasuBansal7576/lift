#!/usr/bin/env python3
"""Record a real interactive command as an asciicast. It never supplies approval input."""
import json
import os
import pty
import sys
import time

if len(sys.argv) < 3:
    raise SystemExit("record-tty.py CAST COMMAND [ARGS...]")
started = time.monotonic()
with open(sys.argv[1], "w", encoding="utf-8") as output:
    output.write(json.dumps({"version": 2, "width": 120, "height": 36,
                             "timestamp": int(time.time()), "env": {"TERM": "xterm-256color"}}) + "\n")
    output.flush()

    def master_read(fd):
        data = os.read(fd, 4096)
        if data:
            output.write(json.dumps([time.monotonic() - started, "o", data.decode("utf-8", "replace")]) + "\n")
            output.flush()
        return data

    status = pty.spawn(sys.argv[2:], master_read=master_read)
raise SystemExit(os.waitstatus_to_exitcode(status))
