# Private playtest 8

This release keeps the version 7 save format and all three slot keys. New request and telemetry fields are optional in older saves. Keep access restricted. The game requires no server storage and bundles its assets. See README.md for local commands, STATUS.md for test coverage and ASSETS.md for attribution. The two editions keep separate local saves. Export version 7 slots before clearing browser data. No automatic conversion of Classic saves is attempted.

To recreate the web archive after building, run this command inside dist.

```sh
python3 -m zipfile -c ../Gut-Feeling-Web.zip *
```

The root of the archive must contain index.html, classic.html and both game bundles. Do not upload publicly without the owner's approval.
