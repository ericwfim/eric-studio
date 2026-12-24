import os
import signal
import subprocess
import time
import unittest
from unittest.mock import patch

from fastapi import HTTPException

import sys
if sys.platform != "darwin":
    raise unittest.SkipTest("macOS only")
import process_manager as pm


class Processes(unittest.TestCase):
    def test_restricted(self):
        for pid in (1, os.getpid(), os.getppid()):
            self.assertIsNone(pm.ticket_for(pm.identity(pid)))
        for path in ('/System/Library/CoreServices/Finder.app/Contents/MacOS/Finder',
                     '/Applications/Eric Studio.app/Contents/MacOS/ParkStudio', '/usr/bin/login'):
            self.assertIsNone(pm.ticket_for((12345, 1, b'a', path)))

    def test_reused_pid(self):
        before = (12345, 1, b'a', '/Applications/A')
        after = (12345, 1, b'b', '/Applications/A')
        with patch.object(pm, 'identity', return_value=after), patch.object(os, 'kill') as kill:
            with self.assertRaises(HTTPException):
                pm.stop(pm.Stop(pid=12345, ticket=pm.ticket_for(before)))
            kill.assert_not_called()

    def test_signals(self):
        for ignore in (False, True):
            cmd = 'trap "" TERM; exec /bin/sleep 20' if ignore else 'exec /bin/sleep 20'
            with subprocess.Popen(['/bin/sh', '-c', cmd]) as child:
                try:
                    time.sleep(.15)
                    row = next(r for r in pm.snapshot() if r['pid'] == child.pid)
                    self.assertIsNone(row['ticket'])
                    with patch.object(pm, 'ticket_for', side_effect=lambda item:
                                      'fixture' if item and item[0] == child.pid else None):
                        target = pm.Stop(pid=child.pid, ticket='fixture')
                        self.assertEqual(pm.stop(target), not ignore)
                        if ignore:
                            self.assertIsNone(child.poll())
                            target.force = True
                            self.assertTrue(pm.stop(target))
                        self.assertEqual(child.wait(timeout=2), -(signal.SIGKILL if ignore else signal.SIGTERM))
                finally:
                    if child.poll() is None:
                        child.kill()
