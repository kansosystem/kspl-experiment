# Third-Party Notices

The license for this repository as a whole is [`LICENSE.md`](LICENSE.md) (MIT). **Only the files listed below originate from work under another license**, so their notices are here beside it.

Caution: **When you add a file that declares an origin, add it here too.** A source's comments can name the origin as well, but a recipient of the distributed files cannot look in a comment. This document is the notices' canonical source.

`make test-conventions` guards four rules on it:

* **A file carrying a license's own words is listed here.** Such words are an `SPDX-License-Identifier`, a `Copyright (c)` line or a license's grant. Code copied with its header brings its terms with it.
* **Every file listed here exists**, so a rename cannot leave a notice pointing at nothing.
* **A file owing a notice is outside what the release ships.** The release's zip holds `LICENSE.md` but not this file. So no such file may stand in what the zip takes (`RELEASED` in `tests/support/conventions_notice.kspl`). Today they stand under `lib/ksos/`, `lib/ksai/`, `ksagent/` and `ksmd/tests/`, which it does not take.
* **Every binary file is listed under "Binary files" with where it comes from.** A model's weights inherit the license of the model that they were converted from.

## Raspberry Pi pico-sdk / pico-examples (BSD-3-Clause)

* Origin: `https://github.com/raspberrypi/pico-sdk` and `https://github.com/raspberrypi/pico-examples`
* Copyright holder: Raspberry Pi (Trading) Ltd.
* License: BSD-3-Clause (the full text is below)

**The sources themselves are not copied.** They are rewritten as plain register offsets, without using pico-sdk's headers. The values are computed from pico-sdk's sources and register-definition headers, and confirmed by comparing the resulting byte sequences.

The notice is here anyway because **it is cheaper than arguing over whether the work is derivative**.

| File | What it originates from |
| :-- | :-- |
| `lib/ksos/port/rp2040/boot2_generic_03h.S` | the order of the SSI settings and the exit handling in `boot_stage2/boot2_generic_03h.S` and `exit_from_boot2.S` |
| `lib/ksos/port/rp2040/pad_checksum.kspl` | how `boot_stage2/pad_checksum` applies the checksum |
| `lib/ksos/port/rp2040/elf2uf2.kspl` | the shape of `elf2uf2`'s output |
| `lib/ksos/drivers/rp2040/adc.kspl` | the register addresses and field positions in `regs/adc.h` and `regs/resets.h` |
| `lib/ksos/drivers/rp2040/clocks.kspl` | the values in the register headers, and the procedures in `xosc.c`, `pll.c` and `runtime_init_clocks.c` |
| `lib/ksos/drivers/rp2040/gpio.kspl` | the register addresses and field positions in `hardware_regs` |
| `lib/ksos/drivers/rp2040/i2c.kspl` | the values in `regs/i2c.h`, the derivation of the SCL divisor, and the initialization procedure |
| `lib/ksos/drivers/rp2040/pwm.kspl` | the register addresses and field positions in `regs/{pwm,resets,addressmap}.h` |
| `lib/ksos/drivers/rp2040/resets.kspl` | the procedure for waiting on the release |
| `lib/ksos/drivers/rp2040/rtc.kspl` | the values in the register headers, and the numbering of the days of the week |
| `lib/ksos/drivers/rp2040/timer.kspl` | the register addresses and field positions in `regs/{timer,addressmap}.h` |
| `lib/ksos/drivers/rp2040/usb_cdc.kspl` | the values in the register headers and `structs/usb_dpram.h`, and pico-examples' USB start-up procedure |

```text
Copyright (c) 2020 Raspberry Pi (Trading) Ltd.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors
   may be used to endorse or promote products derived from this software
   without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## llama.cpp (MIT)

* Origin: `https://github.com/ggml-org/llama.cpp`, as vendored by the `llama-cpp-python` package 0.3.36
* Copyright holder: The ggml authors
* License: MIT (the full text is below)

**No source is copied.** The table is generated from llama.cpp's data, and the splitting rule is written anew in KSPL. ksai must give the same tokens as llama.cpp, so it follows llama.cpp's data and its reading of the rule. **The quantized weights and Qwen3.5's delta net are written anew too.** They follow the order of operations of ggml, llama.cpp's tensor library, so that ksai's numbers are the same bits as llama.cpp's.

| File | What it originates from |
| :-- | :-- |
| `lib/ksai/unicode_class.kspl` | the letter, number and white-space classes in `unicode-data.cpp`, generated by `lib/ksai/tools/gen_unicode_class.py` |
| `lib/ksai/pretokenizer.kspl` | the order and corner cases of `unicode_regex_split_custom_qwen2` in `unicode.cpp`, and its reading of UTF-8 |
| `lib/ksai/quant.kspl` | the block decoders of `dequantize_row_*` in `ggml-quants.c`, product by product. The integer products of `ggml_vec_dot_q3_K_q8_K` to `ggml_vec_dot_q6_K_q8_K`, `ggml_vec_dot_q8_0_q8_0` and `ggml_vec_dot_q5_0_q8_0`. The rounding of inputs in `quantize_row_q8_K_ref` and `quantize_row_q8_0` |
| `lib/ksai/delta_net.kspl` | the steps of llama.cpp's `qwen35` graph, with ggml's `ssm_conv` and its fused `gated_delta_net` |

```text
MIT License

Copyright (c) 2023-2026 The ggml authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## The Unicode Character Database (Unicode License v3)

* Origin: `https://www.unicode.org/ucd/`, through llama.cpp's `unicode-data.cpp`, which is built from it
* Copyright holder: Unicode, Inc.
* License: Unicode License v3 (the full text is below)

**The letter, number and white-space classes are Unicode's data.** llama.cpp turns the Unicode Character Database into its tables, and ksai's table is generated from those. So the notice of the data's own source travels with it.

| File | What it originates from |
| :-- | :-- |
| `lib/ksai/unicode_class.kspl` | the general categories and white-space property of the Unicode Character Database, as llama.cpp's `unicode-data.cpp` holds them |

```text
UNICODE LICENSE V3

COPYRIGHT AND PERMISSION NOTICE

Copyright © 1991-2023 Unicode, Inc.

NOTICE TO USER: Carefully read the following legal agreement. BY
DOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR
SOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE
TERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT
DOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.

Permission is hereby granted, free of charge, to any person obtaining a
copy of data files and any associated documentation (the "Data Files") or
software and any associated documentation (the "Software") to deal in the
Data Files or Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, and/or sell
copies of the Data Files or Software, and to permit persons to whom the
Data Files or Software are furnished to do so, provided that either (a)
this copyright and permission notice appear with all copies of the Data
Files or Software, or (b) this copyright and permission notice appear in
associated Documentation.

THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
THIRD PARTY RIGHTS.

IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE
BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES,
OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA
FILES OR SOFTWARE.

Except as contained in this notice, the name of a copyright holder shall
not be used in advertising or otherwise to promote the sale, use or other
dealings in these Data Files or Software without prior written
authorization of the copyright holder.
```

## Qwen3-4B-Instruct-2507's chat template (Apache-2.0)

* Origin: `https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507`, as the GGUF file of `https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF` carries it
* Copyright holder: Alibaba Cloud (the Qwen team)
* License: Apache-2.0, `https://www.apache.org/licenses/LICENSE-2.0`

**Only the chat template is copied, not the weights.** A chat template is the text a model was trained to read around each message. A server must write it exactly, so it is copied word for word.

| File | What it originates from |
| :-- | :-- |
| `lib/ksai/tests/qwen_data/tiny_qwen3.gguf` | the template, as the value of its `tokenizer.chat_template` |
| `lib/ksai/tests/qwen_data/template_cases.json` | conversations, each with the text the template renders for it |
| `lib/ksai/examples/chat_server/template.kspl` | the template's fixed text, and the order of its branches |

## Qwen3.5-9B's chat template (Apache-2.0)

* Origin: `https://huggingface.co/Qwen/Qwen3.5-9B`, as the GGUF file of `https://huggingface.co/unsloth/Qwen3.5-9B-GGUF` carries it
* Copyright holder: Alibaba Cloud (the Qwen team)
* License: Apache-2.0, `https://www.apache.org/licenses/LICENSE-2.0`

**Only the chat template is copied, not the weights**, for the reason the section above gives.

| File | What it originates from |
| :-- | :-- |
| `lib/ksai/tests/qwen_data/tiny_qwen35.gguf` | the template, as the value of its `tokenizer.chat_template` |
| `lib/ksai/tests/qwen_data/template35_cases.json` | conversations, each with the text the template renders for it |
| `lib/ksai/examples/chat_server/template35.kspl` | the template's fixed text, and the order of its branches |

## python-docx and openpyxl (MIT)

* Origin: the `python-docx` package 1.2.0 and the `openpyxl` package 3.1.5, from PyPI
* Copyright holders: Steve Canny (python-docx); openpyxl
* License: MIT (the full texts are below)

**No program source is copied.** ksagent's two Office test files were written by these libraries, so each holds parts of the library's own. The document's styles, theme and settings come from python-docx's default template. The workbook's theme is the one openpyxl writes into every workbook.

| File | What it originates from |
| :-- | :-- |
| `ksagent/tests/office_data/rules.docx` | python-docx's default template: its styles, theme and settings parts |
| `ksagent/tests/office_data/leave.xlsx` | openpyxl's built-in theme part |

python-docx:

```text
The MIT License (MIT)
Copyright (c) 2013 Steve Canny, https://github.com/scanny

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

openpyxl:

```text
This software is under the MIT Licence
======================================

Copyright (c) 2010 openpyxl

Permission is hereby granted, free of charge, to any person obtaining a
copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be included
in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## axe-core (MPL-2.0)

* Origin: `https://github.com/dequelabs/axe-core`, the file `axe.min.js` of the npm package `axe-core` 4.14.0
* Copyright holder: Deque Systems, Inc.
* License: the Mozilla Public License 2.0, `https://mozilla.org/MPL/2.0/`. The parts it bundles are under MIT and ISC (their notices are below)

**The file is copied unchanged**, with its own notice at its head. So the browser checks run the same checker on every machine, with no download. Only the checks use it; no page the packages build holds it. Its SHA-256 is checked before each run (`ksmd/tests/browser/axe.mjs`).

| File | What it originates from |
| :-- | :-- |
| `ksmd/tests/browser/axe.min.js` | the whole file, as the package ships it |

The notices of the parts it bundles, from the package's `LICENSE-3RD-PARTY.txt`:

```text
-----------------------------------------------------------------------------
                              MIT License
  Applies to:
  - colorjs.io; Copyright (c) 2021 Lea Verou, Chris Lilley
  - core-js-pure; Copyright (c) 2014-2023 Denis Pushkarev
  - css-selector-parser; Copyright (c) 2013 Dulin Marat
  - doT.js; Copyright (c) 2011 Laura Doktorova
      Software includes portions from jQote2 Copyright (c) 2010 aefxx,
      http://aefxx.com/ licensed under the MIT license.
  - emoji-regex; Copyright (c) Mathias Bynens <https://mathiasbynens.be/>
  - es6-iterator; Copyright (c) 2013-2017 Mariusz Nowak (www.medikoo.com)
  - es6-promise;
      Copyright (c) 2014 Yehuda Katz, Tom Dale, Stefan Penner and contributors
  - event-emitter; Copyright (C) 2012-2015 Mariusz Nowak (www.medikoo.com)
  - is-promise; Copyright (c) 2014 Forbes Lindesay
  - lru-queue; Copyright (C) 2014 Mariusz Nowak (www.medikoo.com)
  - typedarray;
      Copyright (c) 2010, Linden Research, Inc.
      Copyright (c) 2012, Joshua Bell
  - weakmap-polyfill; Copyright (c) 2015-2021 polygonplanet
-----------------------------------------------------------------------------

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


-----------------------------------------------------------------------------
                              ISC License
  Applies to:
  - d; Copyright (c) 2013-2019, Mariusz Nowak, @medikoo, medikoo.com
  - es5-ext; Copyright (c) 2011-2022, Mariusz Nowak, @medikoo, medikoo.com
  - es6-symbol; Copyright (c) 2013-2019, Mariusz Nowak, @medikoo, medikoo.com
  - es6-weak-map; Copyright (c) 2013-2018, Mariusz Nowak, @medikoo, medikoo.com
  - ext; Copyright (c) 2011-2022, Mariusz Nowak, @medikoo, medikoo.com
  - memoizee; Copyright (c) 2012-2018, Mariusz Nowak, @medikoo, medikoo.com
  - next-tick; Copyright (c) 2012-2020, Mariusz Nowak, @medikoo, medikoo.com
  - timers-ext; Copyright (c) 2013-2018, Mariusz Nowak, @medikoo, medikoo.com
  - type; Copyright (c) 2019, Mariusz Nowak, @medikoo, medikoo.com
-----------------------------------------------------------------------------

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE
OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.
```

## Public-domain origins

**No notice is owed for these.** They are listed so that every origin a source declares is found in one place (the caution above).

| File | What it originates from | Origin |
| :-- | :-- | :-- |
| `std/list.kspl` | `fmix32`, MurmurHash3's finalizer (Austin Appleby) | `https://github.com/aappleby/smhasher` |
| `lib/kscrypt/tests/kat_data.kspl` | Known-answer vectors for ML-KEM and ML-DSA, from NIST's ACVP server. A long output is held as its SHA-256 | `https://github.com/usnistgov/ACVP-Server` |

## What is not bundled

**What is listed here appears only by name; the content is not included.** No notice is owed, but a reader not told that it is missing goes looking for it.

| Name | Where it appears | What is not included |
| :-- | :-- | :-- |
| Freenove 4WD car kit | `lib/ksos/boards/freenove_4wd_pico/` | The vendor material itself. **It is a rule not to copy it in** ("Where the facts come from" in [`lib/ksos/docs/SPEC-board.md`](lib/ksos/docs/SPEC-board.md)). Only hardware facts, such as pin numbers, are used, read from the official repository |
| Qwen | `lib/ksai/qwen.kspl`, `lib/ksai/examples/`, `lib/ksai/tools/` | The weights. Only the code that reads or converts them is present. **Whoever downloads and uses them follows Qwen's own license** |
| Llama | `lib/ksai/examples/llama_engine/` | Meta's weights. The bundled `mini_llama.safetensors` is made here, with a vocabulary of 12 and two layers; only the shape is borrowed |
| NumPy / gguf / llama-cpp-python | `lib/ksai/tools/*.py` | The packages themselves. The tools assume you install them on your own machine |
| OpenSSL | `lib/kscrypt/tls.kspl`, `lib/kscrypt/tls_server.kspl`, `lib/kscrypt/crypto.kspl`, `lib/kscrypt/kem.kspl`, `lib/kscrypt/sign.kspl` | The library itself. Only the caller's declarations are present |
| zlib | `lib/ksimage/png.kspl`, `lib/ksimage/tests/png_test.kspl`, `lib/kszip/zip.kspl`, `lib/kszip/tests/make_zip.kspl` | The library itself. Only the caller's declarations are present |

## Binary files

**Every file git treats as binary is here, with where it comes from.** A borrowed one is also listed in its license's section above, with the notice it owes.

| File | Where it comes from | License |
| :-- | :-- | :-- |
| `.vscode/extensions/kspl/kspl-file.ico` | Made here: the `.kspl` file icon, rendered at 16 to 256 pixels from [`.vscode/extensions/kspl/kspl-file.svg`](.vscode/extensions/kspl/kspl-file.svg), which reuses the brush strokes of [`docs/kspl-icon.svg`](docs/kspl-icon.svg) | This repository's |
| `.vscode/extensions/kspl/icon.png` | Made here: the VS Code extension's icon, rendered from [`docs/kspl-icon.svg`](docs/kspl-icon.svg). Its K was generated with OpenAI's image-generation tool and selected by Kanso System, then traced here into an outline that uses no font. The `.kspl` and `.ksmd` file icons reuse the same K | This repository's ([`LICENSE.md`](LICENSE.md)), to the extent copyright applies |
| `ksmd/port/desktop/ksmd.ico` | Made here: the file icon of `.ksmd` documents, rendered at 16 to 256 pixels from [`ksmd/port/desktop/ksmd.svg`](ksmd/port/desktop/ksmd.svg). That drawing reuses the brush-written K of [`docs/kspl-icon.svg`](docs/kspl-icon.svg) | This repository's |
| `ksagent/tests/office_data/leave.xlsx` | Made here: a workbook written by openpyxl, with shared strings, a formula's cached value and furigana added by [`ksagent/tests/make_office_fixtures.py`](ksagent/tests/make_office_fixtures.py). Its theme part is the one openpyxl writes into every workbook | This repository's; the theme is openpyxl's (MIT, "python-docx and openpyxl" above) |
| `ksagent/tests/office_data/rules.docx` | Made here: a document written by python-docx, with list numbering, tracked changes, a text box and a footnote added by [`ksagent/tests/make_office_fixtures.py`](ksagent/tests/make_office_fixtures.py). Its styles, theme and settings come from python-docx's default template | This repository's; those parts are python-docx's (MIT, "python-docx and openpyxl" above) |
| `lib/ksai/examples/llama_engine/mini_llama.safetensors` | Made here: tiny weights of Llama's shape (a vocabulary of 12, two layers), trained by this repository's own code | This repository's ([`LICENSE.md`](LICENSE.md)) |
| `lib/ksai/tests/quant_data/bf16.bin` | Made here: seeded random numbers in GGUF's BF16 format, and their reference values from llama.cpp's Python package `gguf`, written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/quant_data/dot_q3_k.bin` | Made here: seeded random weights in GGUF's Q3_K format and seeded input rows. llama.cpp's C library, in its Python package `llama_cpp`, rounded the inputs and computed the products. Written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/quant_data/dot_q4_k.bin` | Made here: seeded random weights in GGUF's Q4_K format and seeded input rows. llama.cpp's C library, in its Python package `llama_cpp`, rounded the inputs and computed the products. Written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/quant_data/dot_q5_0.bin` | Made here: seeded random weights in GGUF's Q5_0 format and seeded input rows. llama.cpp's C library, in its Python package `llama_cpp`, rounded the inputs and computed the products. Written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/quant_data/dot_q5_k.bin` | Made here: seeded random weights in GGUF's Q5_K format and seeded input rows. llama.cpp's C library, in its Python package `llama_cpp`, rounded the inputs and computed the products. Written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/quant_data/dot_q6_k.bin` | Made here: seeded random weights in GGUF's Q6_K format and seeded input rows. llama.cpp's C library, in its Python package `llama_cpp`, rounded the inputs and computed the products. Written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/quant_data/dot_q8_0.bin` | Made here: seeded random weights in GGUF's Q8_0 format and seeded input rows. llama.cpp's C library, in its Python package `llama_cpp`, rounded the inputs and computed the products. Written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/quant_data/f16.bin` | Made here: seeded random numbers in GGUF's F16 format, and their reference values from llama.cpp's Python package `gguf`, written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/quant_data/q3_k.bin` | Made here: seeded random numbers in GGUF's Q3_K format, and their reference values from llama.cpp's Python package `gguf`, written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/quant_data/q4_k.bin` | Made here: seeded random numbers in GGUF's Q4_K format, and their reference values from llama.cpp's Python package `gguf`, written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/quant_data/q5_0.bin` | Made here: seeded random numbers in GGUF's Q5_0 format, and their reference values from llama.cpp's Python package `gguf`, written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/quant_data/q5_k.bin` | Made here: seeded random numbers in GGUF's Q5_K format, and their reference values from llama.cpp's Python package `gguf`, written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/quant_data/q6_k.bin` | Made here: seeded random numbers in GGUF's Q6_K format, and their reference values from llama.cpp's Python package `gguf`, written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/quant_data/q8_0.bin` | Made here: seeded random numbers in GGUF's Q8_0 format, and their reference values from llama.cpp's Python package `gguf`, written by [`lib/ksai/tools/make_quant_fixtures.py`](lib/ksai/tools/make_quant_fixtures.py) | This repository's |
| `lib/ksai/tests/qwen_data/tiny_qwen3.gguf` | Made here: seeded random weights of Qwen3's shape (2 blocks, 32 wide), written by [`lib/ksai/tools/make_qwen_fixtures.py`](lib/ksai/tools/make_qwen_fixtures.py) through llama.cpp's Python package `gguf`. It carries Qwen3-4B-Instruct-2507's chat template (its section above) | This repository's; the chat template Apache-2.0 |
| `lib/ksai/tests/qwen_data/tiny_qwen35.gguf` | Made here: seeded random weights of Qwen3.5's shape (4 blocks, 32 wide, two of them delta nets), written by [`lib/ksai/tools/make_qwen35_fixtures.py`](lib/ksai/tools/make_qwen35_fixtures.py) through llama.cpp's Python package `gguf`. It carries Qwen3.5-9B's chat template (its section above) | This repository's; the chat template Apache-2.0 |
| `lib/ksos/demo/cortex_m/pilot_policy.safetensors` | Made here: the Edge AI car's piloting policy, trained on a PC by this repository's own code | This repository's |
| `lib/kscrypt/tests/fuzz_seeds/client_hello.tls` | Made here: the first flight kscrypt's client sends, offering TLS 1.3, captured from a handshake in memory by [`lib/kscrypt/tests/make_fuzz_seeds.kspl`](lib/kscrypt/tests/make_fuzz_seeds.kspl) | This repository's |
| `lib/kscrypt/tests/fuzz_seeds/client_hello_tls12.tls` | Made here: the same client's first flight, held to TLS 1.2, captured by [`lib/kscrypt/tests/make_fuzz_seeds.kspl`](lib/kscrypt/tests/make_fuzz_seeds.kspl) | This repository's |
| `lib/kscrypt/tests/fuzz_seeds/server_flight_tls12.tls` | Made here: a server's TLS 1.2 answer to the first, with a test chain made at that run, captured by [`lib/kscrypt/tests/make_fuzz_seeds.kspl`](lib/kscrypt/tests/make_fuzz_seeds.kspl) | This repository's |
| `ksplc/tests/prog/embed_data/raw.bin` | Made here: sample bytes for the `embed` tests | This repository's |

## Further reading

* [`LICENSE.md`](LICENSE.md) — the license for this repository as a whole.
* [`lib/ksos/docs/DESIGN-rtos.md`](lib/ksos/docs/DESIGN-rtos.md) — "The RP2040 port" says how the three files under `lib/ksos/port/rp2040/` above compute their values. It also says how the values are confirmed. "The peripheral drivers" says what each driver originates from.
