# Third-party notices

Citizen Telemetry uses the open-source software below. Each package keeps its own license; the Citizen Telemetry [LICENSE](LICENSE) does not apply to them.

## Included in the app (`web/dist`)

These libraries are compiled into the dashboard and ship with the app.

| Package | Version | License | Copyright |
| --- | --- | --- | --- |
| [Svelte](https://github.com/sveltejs/svelte) | 5.59.2 | MIT | Copyright (c) 2016-2026 Svelte Contributors |
| [clsx](https://github.com/lukeed/clsx) | 2.1.1 | MIT | Copyright (c) Luke Edwards (lukeed.com) |
| [esm-env](https://github.com/benmccann/esm-env) | 1.2.2 | MIT | Copyright 2022 Benjamin McCann |
| [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | 2.0.4 | MIT | Copyright (c) 2009 Kazuhiko Arase |

All four use the MIT License:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Installed by `installer.bat`

These Python packages are not included in the app. `installer.bat` downloads them from PyPI, together with their own license files and the packages they depend on. Versions are those tested with this release.

| Package | Version | License | Copyright |
| --- | --- | --- | --- |
| [aiohttp](https://github.com/aio-libs/aiohttp) | 3.14.5 | Apache-2.0 AND MIT | aio-libs contributors |
| [pywebview](https://github.com/r0x0r/pywebview) | 6.2.1 | BSD-3-Clause | Copyright (c) 2014-2017, Roman Sirokov |
| [grpcio](https://github.com/grpc/grpc) | 1.86.0 | Apache-2.0 | The gRPC Authors |
| [protobuf](https://github.com/protocolbuffers/protobuf) | 7.36.2 | BSD-3-Clause | Copyright 2008 Google Inc. |

## Development tools

Vite, TypeScript and svelte-check are used only to build and check the dashboard. They are not part of the app.

## Other content

- **Ship images** are downloaded at run time from [FleetYards.net](https://fleetyards.net) and shown with a FleetYards credit. They belong to their owners.
- **Star Citizen** is a trademark of Cloud Imperium Rights LLC. The telemetry definitions in `sc_telemetry_v1.proto` describe the game's telemetry service. Citizen Telemetry is an independent community project, not affiliated with or endorsed by Cloud Imperium Games.
