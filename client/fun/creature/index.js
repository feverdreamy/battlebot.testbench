// Shelf two: faces, animals, cloth and company.
import { cloth } from './cloth.js';
import { dolls } from './dolls.js';
import { ears } from './ears.js';
import { flutter } from './flutter.js';
import { hair } from './hair.js';
import { hats } from './hats.js';
import { headgear } from './headgear.js';
import { heads } from './heads.js';
import { hides } from './hides.js';
import { mascots } from './mascots.js';
import { mouths } from './mouths.js';
import { rags } from './rags.js';
import { skins } from './skins.js';
import { tails } from './tails.js';
import { wings } from './wings.js';

export const creature = {
  ...heads, ...mouths, ...ears, ...wings, ...flutter, ...tails, ...hair, ...hides, ...skins, ...hats, ...headgear, ...cloth,
    ...rags, ...mascots, ...dolls
};
