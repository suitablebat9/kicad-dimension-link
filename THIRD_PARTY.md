# Third-party notices

`proto/` contains Protocol Buffer definitions from the KiCad source tree, branch `10.0`, retrieved December 18, 2026:

https://github.com/KiCad/kicad-source-mirror/tree/10.0/api/proto

These files retain their original copyright and GPL-3.0-or-later notices. They are schema data loaded by this client. Google well-known Protocol Buffer definitions are supplied by protobufjs under its distribution's notices.

The macOS runtime dynamically loads KiCad's installed NNG library. The Windows package bundles NNG1.11, built from https://github.com/nanomsg/nng/tree/v1.11 under its MIT license, included as `lib/NNG-LICENSE.txt`. NNG source is not committed to this repository; the build workflow retrieves the versioned upstream source.

`protobufjs` is distributed under the BSD-3-Clause license. Bun's compiled runtime and its dependencies retain their respective licenses: https://bun.sh/docs/project/licensing .
