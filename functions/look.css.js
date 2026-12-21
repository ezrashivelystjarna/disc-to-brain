// SPDX-License-Identifier: Apache-2.0
// /look.css: the look saved in the tools admin (KV binding LOOK), else the static look.css. See edge/look-serve.js.
import { serveLook } from '../edge/look-serve.js';

export const onRequest = context => serveLook(context, 'disc-to-brain', 'look.css');
