# Third-party notices

Citizen Telemetry uses the open-source software below. Each package keeps its own license; the Citizen Telemetry [LICENSE](LICENSE) does not apply to them.

## Included in the interface

These libraries are compiled into the interface, inside `CitizenTelemetry.exe`.

| Package | Version | License | Copyright |
| --- | --- | --- | --- |
| [Svelte](https://github.com/sveltejs/svelte) | 5.59.2 | MIT | Copyright (c) 2016-2026 Svelte Contributors |
| [clsx](https://github.com/lukeed/clsx) | 2.1.1 | MIT | Copyright (c) Luke Edwards (lukeed.com) |
| [esm-env](https://github.com/benmccann/esm-env) | 1.2.2 | MIT | Copyright 2022 Benjamin McCann |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) | 1.3.0 | MIT | Copyright (c) 2016-2026 Arseny Kapoulkine |
| [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | 2.0.4 | MIT | Copyright (c) 2009 Kazuhiko Arase |

All five use the MIT License:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

[Draco](https://github.com/google/draco) (draco3dgltf 1.5.9, Copyright The Draco Authors: Google Inc. and other contributors) reads the ship models. It is unmodified, under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0), whose text is in the app's `licenses/rust/Apache-2.0.txt`.

### Fonts of the app themes and dashboards

The app themes use these fonts, and the screens of the dashboards Electrolize, bundled in `web/src/fonts` (Latin subsets, as packaged by [Fontsource](https://fontsource.org) 5.3.0). Each is licensed under the [SIL Open Font License 1.1](https://openfontlicense.org); every copyright line and the full licence text follow the table.

| Font | License | Copyright |
| --- | --- | --- |
| Electrolize | OFL-1.1 | Copyright (c) 2011, Cyreal, Reserved Font Name "Electrolize" |
| Exo 2 | OFL-1.1 | Copyright 2013 The Exo 2 Project Authors |
| IBM Plex Mono | OFL-1.1 | Copyright 2017 IBM Corp. |
| JetBrains Mono | OFL-1.1 | Copyright 2020 The JetBrains Mono Project Authors |
| Jost | OFL-1.1 | Copyright 2020 The Jost Project Authors |
| Nunito Sans | OFL-1.1 | Copyright 2016 The Nunito Sans Project Authors |
| Rajdhani | OFL-1.1 | Copyright (c) 2014 Indian Type Foundry |
| Saira Condensed | OFL-1.1 | Copyright 2016 The Saira Project Authors, Reserved Font Name "Saira" |
| Saira Stencil One | OFL-1.1 | Copyright 2019 The Saira Stencil Project Authors |
| Share Tech Mono | OFL-1.1 | Copyright (c) 2012, Carrois Type Design, Ralph du Carrois, Reserved Font Name "Share" |

```text
Electrolize: Copyright (c) 2011, Cyreal (www.cyreal.org), with Reserved Font Name "Electrolize"
Exo 2: Copyright 2013 The Exo 2 Project Authors (https://github.com/googlefonts/Exo-2.0)
IBM Plex Mono: Copyright 2017 IBM Corp. All rights reserved.
JetBrains Mono: Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)
Jost: Copyright 2020 The Jost Project Authors (https://github.com/indestructible-type/Jost)
Nunito Sans: Copyright 2016 The Nunito Sans Project Authors (https://github.com/Fonthausen/NunitoSans)
Rajdhani: Copyright (c) 2014 Indian Type Foundry (info@indiantypefoundry.com)
Saira Condensed: Copyright 2016 The Saira Project Authors (omnibus.type@gmail.com), with Reserved Font Name "Saira"
Saira Stencil One: Copyright 2019 The Saira Stencil Project Authors (https://github.com/Omnibus-Type/Saira)
Share Tech Mono: Copyright (c) 2012, Carrois Type Design, Ralph du Carrois (www.carrois.com post@carrois.com), with Reserved Font Name "Share"

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
http://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

### Spoken alert lines

The voice files in `web/public/voices` (ALERTS & SOUNDS → VOICE) were made with the [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) text-to-speech model and its voices af_heart, af_bella and bf_emma (Copyright hexgrad, [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)), through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT). Only the sound files ship; the model does not.

## Included in `CitizenTelemetry.exe`

The app is written in [Rust](https://www.rust-lang.org) and built on [Tauri](https://tauri.app). Cargo lists every Rust package it contains when the app is built: the list, with versions and links to the source code, and every licence text are in the app's `licenses` folder.

| Component | License | Copyright |
| --- | --- | --- |
| Rust packages (`licenses/rust-packages.md`) | mostly MIT or Apache-2.0; a few BSD, Zlib, Unicode-3.0, CDLA-Permissive-2.0 and MPL-2.0 | their respective authors |
| Rust standard library | MIT or Apache-2.0 | The Rust Project contributors |
| Microsoft WebView2 SDK loader | BSD-3-Clause | Microsoft Corporation |
| Microsoft Visual C++ runtime (linked in) | Microsoft Visual Studio license (distributable code) | Microsoft Corporation |

The packages under the Mozilla Public License 2.0 are used unmodified; their source code is at the links of the list.

The WebView2 runtime itself is part of Windows 11 and is not shipped with the app.

## Development tools

Vite, TypeScript and svelte-check are used only to build and check the dashboard. They are not part of the app.

kokoro-onnx (MIT), the Kokoro model (Apache-2.0) and espeak-ng (GPL-3.0, through espeakng-loader) were used only to make the voice files once. They are not part of the app.

## Other content

- **Ship images and models** are downloaded at run time from [FleetYards.net](https://fleetyards.net) and shown with a FleetYards credit. They belong to their owners. The small pictures of the ready-made dashboards (`web/src/dashboards/pictures`) are pictures of the app itself; one shows such a photo.
- **Star Citizen** is a trademark of Cloud Imperium Rights LLC. The telemetry definitions in `proto/sc_telemetry_v1.proto` describe the game's telemetry service. Citizen Telemetry is an independent community project, not affiliated with or endorsed by Cloud Imperium Games.
