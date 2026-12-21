// SPDX-License-Identifier: Apache-2.0
// /look.json: the look saved in the tools admin (KV binding LOOK), else the static look.json. See edge/look-serve.js.
import { serveLook } from '../edge/look-serve.js';

export const onRequest = context => serveLook(context, 'disc-to-brain', 'look.json');
