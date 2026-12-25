/**
 * Every colour a fighter is made of. Four colourways each; index 0 is canonical.
 * All fighters share one set of material names so the drawing code, tints and UI can treat them alike.
 */
import type { FighterId } from '../sim/types';
import { mix, type Mat } from './cel';

export type MatKey =
  | 'skin' | 'hair' | 'streak'
  | 'coat' | 'lining' | 'inner' | 'trim'
  | 'legs' | 'boots' | 'gloves'
  | 'metal' | 'metal2' | 'wood' | 'glow' | 'dark';

export interface Palette {
  name: string;
  /** Two colours for UI swatches and player tags. */
  main: string;
  accent: string;
  m: Record<MatKey, Mat>;
}

/** Shade by sliding toward violet, not by going grey. */
export function gel(base: string, amt = 0.42, lit?: string): Mat {
  return { base, shade: mix(base, '#331553', amt), lit: lit ?? mix(base, '#fff6dc', 0.38) };
}
const M = (base: string, shade: string, lit?: string): Mat => ({ base, shade, lit: lit ?? mix(base, '#fff6dc', 0.38) });

const FRESNEL: Palette[] = [
  {
    name: 'Skerry Nine', main: '#3a66cc', accent: '#ffc847',
    m: {
      skin: M('#e3a67e', '#b06a68'), hair: M('#e4e8ef', '#a0a4c4'), streak: M('#ffc847', '#d98527'),
      coat: M('#3a66cc', '#28307e', '#6d95ea'), lining: M('#ffc847', '#d4802a'), inner: M('#f6e9cb', '#c8ada8'), trim: M('#ffc847', '#c8792a'),
      legs: M('#8fa2c4', '#5b6096'), boots: M('#54466c', '#33264e'), gloves: M('#8a5638', '#5b323c'),
      metal: M('#eab043', '#a5612f', '#ffe39a'), metal2: M('#8d97b3', '#5a5c88'), wood: M('#b07a4c', '#744443'), glow: M('#fff0b0', '#ffd45e'), dark: M('#2a2238', '#1b1428'),
    },
  },
  {
    name: 'Red Can Buoy', main: '#c23a3a', accent: '#f4efe2',
    m: {
      skin: M('#e3a67e', '#b06a68'), hair: M('#f3ead6', '#b9a5b4'), streak: M('#f4efe2', '#b7a7b8'),
      coat: M('#c23a3a', '#7a2147', '#ea6a5a'), lining: M('#f4efe2', '#bda9b8'), inner: M('#38415f', '#25254a'), trim: M('#f4efe2', '#b7a7b8'),
      legs: M('#3c4766', '#282a4e'), boots: M('#f0e2c4', '#b89c9b'), gloves: M('#38415f', '#25254a'),
      metal: M('#d7dbe6', '#8c8db2', '#ffffff'), metal2: M('#8d97b3', '#5a5c88'), wood: M('#5a3c3a', '#3a2337'), glow: M('#ffd9c0', '#ff9a78'), dark: M('#2a2238', '#1b1428'),
    },
  },
  {
    name: 'Sea Fret', main: '#a9bcc4', accent: '#ff8a5c',
    m: {
      skin: M('#c98a63', '#8f5358'), hair: M('#5b4a5e', '#392b48'), streak: M('#ff8a5c', '#c25552'),
      coat: M('#b4c6cc', '#7682a6', '#e2eef0'), lining: M('#ff8a5c', '#bd5254'), inner: M('#5d4668', '#3d2b52'), trim: M('#ff8a5c', '#bd5254'),
      legs: M('#5d6b86', '#3f436b'), boots: M('#8b5a48', '#5a3543'), gloves: M('#5d4668', '#3d2b52'),
      metal: M('#ff9d66', '#bb5a50', '#ffd2ae'), metal2: M('#8d97b3', '#5a5c88'), wood: M('#e4d6bc', '#ab95a0'), glow: M('#ffe6c4', '#ffb780'), dark: M('#2f2a40', '#1f1930'),
    },
  },
  {
    name: 'Night Order', main: '#7a56c8', accent: '#c8f0ff',
    m: {
      skin: M('#e9b596', '#b2767c'), hair: M('#c8a24e', '#8a6147'), streak: M('#c8f0ff', '#83a9d8'),
      coat: M('#7a56c8', '#43307f', '#a98cf0'), lining: M('#c8f0ff', '#7f9fd4'), inner: M('#a9a3c8', '#716a9f'), trim: M('#c8f0ff', '#7f9fd4'),
      legs: M('#2f3d5e', '#1f2346'), boots: M('#7a86a8', '#50547f'), gloves: M('#2f3d5e', '#1f2346'),
      metal: M('#b9c4da', '#737aa6', '#f2f8ff'), metal2: M('#8d97b3', '#5a5c88'), wood: M('#5f5570', '#3e3253'), glow: M('#e6fbff', '#a6def5'), dark: M('#251c3c', '#17102a'),
    },
  },
];

const BALLAST: Palette[] = [
  {
    name: 'Red Lead', main: '#f2702a', accent: '#6fe6ee',
    m: {
      skin: M('#8a5136', '#58303a'), hair: M('#3a2430', '#241522'), streak: M('#ffffff', '#c7bfd8'),
      coat: M('#f2702a', '#ab403c', '#ffa462'), lining: M('#9c3d3c', '#6a2740'), inner: M('#f4dfb4', '#c49c8e'), trim: M('#f4dfb4', '#c49c8e'),
      legs: M('#f2702a', '#ab403c', '#ffa462'), boots: M('#6f7393', '#474670'), gloves: M('#a86b3e', '#6e3d42'),
      metal: M('#58c2a2', '#317c80', '#aef0d4'), metal2: M('#f3bd4c', '#ab6830', '#ffe39a'), wood: M('#94a0c4', '#575b92', '#d2daf0'), glow: M('#74e8ef', '#3aa9c8'), dark: M('#2b2037', '#1a1226'),
    },
  },
  {
    name: 'Harbour Blue', main: '#2f7fc0', accent: '#ffd84f',
    m: {
      skin: M('#8a5136', '#58303a'), hair: M('#3a2430', '#241522'), streak: M('#ffffff', '#c7bfd8'),
      coat: M('#2f7fc0', '#28478c', '#6cb4e6'), lining: M('#28478c', '#1f2d66'), inner: M('#ffd84f', '#d18a35'), trim: M('#ffd84f', '#d18a35'),
      legs: M('#2f7fc0', '#28478c', '#6cb4e6'), boots: M('#5b4a4a', '#3a2b3c'), gloves: M('#ece4d4', '#b0a0b0'),
      metal: M('#e6a94a', '#a35f30', '#ffe39a'), metal2: M('#eef0f5', '#a4a3c4', '#ffffff'), wood: M('#5a6078', '#3a3b5c', '#8f97b4'), glow: M('#fff0a0', '#ffc94f'), dark: M('#2b2037', '#1a1226'),
    },
  },
  {
    name: 'Kelp Bed', main: '#6d8a34', accent: '#ff7f6a',
    m: {
      skin: M('#6b3d2c', '#432434'), hair: M('#c9c3cf', '#8a83a6'), streak: M('#ffffff', '#c7bfd8'),
      coat: M('#7b9a3a', '#475a48', '#aecb63'), lining: M('#475a48', '#2f3b40'), inner: M('#efe6d0', '#b5a2a6'), trim: M('#ff7f6a', '#b54a5c'),
      legs: M('#7b9a3a', '#475a48', '#aecb63'), boots: M('#7a4a3c', '#4e2c3a'), gloves: M('#4d4254', '#312640'),
      metal: M('#b8643f', '#74363f', '#ec9d6c'), metal2: M('#e8d9b0', '#ac9190'), wood: M('#a8a090', '#6d6478', '#dcd6c6'), glow: M('#ff9c8a', '#d8556a'), dark: M('#2b2037', '#1a1226'),
    },
  },
  {
    name: 'White Squall', main: '#e8e6ea', accent: '#e8434f',
    m: {
      skin: M('#a5694a', '#6c3f48'), hair: M('#5a2c22', '#381a26'), streak: M('#ffffff', '#c7bfd8'),
      coat: M('#e8e6ea', '#9f99c0', '#ffffff'), lining: M('#9f99c0', '#6e6794'), inner: M('#e8434f', '#94284f'), trim: M('#e8434f', '#94284f'),
      legs: M('#e8e6ea', '#9f99c0', '#ffffff'), boots: M('#33374f', '#20203c'), gloves: M('#e8434f', '#94284f'),
      metal: M('#4a5272', '#2f3154', '#8590b4'), metal2: M('#e8434f', '#94284f'), wood: M('#d0a04a', '#8f5b3a', '#f7d98e'), glow: M('#ffb3a8', '#f06a70'), dark: M('#2b2037', '#1a1226'),
    },
  },
];

const TOURBILLON: Palette[] = [
  {
    name: 'Plum Complication', main: '#b23a98', accent: '#7ff2c4',
    m: {
      skin: M('#f6d0b8', '#cb8f9c'), hair: M('#43336a', '#271a40', '#7a66ac'), streak: M('#7ff2c4', '#3fae9f'),
      coat: M('#b23a98', '#692370', '#e070c0'), lining: M('#5b2370', '#3b1650'), inner: M('#f3e8ee', '#b8a0c4'), trim: M('#e4ae4c', '#9c5f34'),
      legs: M('#d3c0ea', '#8d74b4'), boots: M('#5b3f86', '#38245c', '#8f74c0'), gloves: M('#efe2f0', '#ae96c2'),
      metal: M('#e4ae4c', '#9c5f34', '#ffe5a4'), metal2: M('#c9cfe0', '#7f82aa', '#ffffff'), wood: M('#e4ae4c', '#9c5f34'), glow: M('#7ff2c4', '#3fae9f', '#d8ffef'), dark: M('#2a1b38', '#1a1026'),
    },
  },
  {
    name: 'Rose Gold', main: '#f0a8a0', accent: '#4a7de0',
    m: {
      skin: M('#f6d0b8', '#cb8f9c'), hair: M('#f2dca0', '#b8938a', '#fff6d0'), streak: M('#5b90f0', '#3a52b4'),
      coat: M('#f0a29c', '#b0607c', '#ffd2c6'), lining: M('#9c4a68', '#6a2f56'), inner: M('#fff4e8', '#c2a8bc'), trim: M('#5b90f0', '#3a52b4'),
      legs: M('#fff0e6', '#bea4b8'), boots: M('#9c4a68', '#6a2f56', '#cf7f94'), gloves: M('#9c4a68', '#6a2f56'),
      metal: M('#e9a07a', '#9c5560', '#ffd8bc'), metal2: M('#e8ecf6', '#9294bc', '#ffffff'), wood: M('#e9a07a', '#9c5560'), glow: M('#7fb0ff', '#4668cf', '#dcebff'), dark: M('#38203e', '#22122c'),
    },
  },
  {
    name: 'Oxidised', main: '#2f8f8a', accent: '#ff9a3c',
    m: {
      skin: M('#c78d6c', '#8d555f'), hair: M('#7c2f2a', '#4c1b32', '#b85a48'), streak: M('#ffa648', '#c5603c'),
      coat: M('#2f8f8a', '#22506c', '#66c4b4'), lining: M('#1f4a5c', '#163044'), inner: M('#f2e4c6', '#b99ea6'), trim: M('#ffa648', '#b85a3a'),
      legs: M('#d9c49c', '#9a7f8a'), boots: M('#7c4436', '#4e2838', '#b2705a'), gloves: M('#f2e4c6', '#b99ea6'),
      metal: M('#c9743f', '#7d3e40', '#f7ae7a'), metal2: M('#c9cfe0', '#7f82aa', '#ffffff'), wood: M('#c9743f', '#7d3e40'), glow: M('#ffb14e', '#e0703a', '#ffe6b0'), dark: M('#24263c', '#161628'),
    },
  },
  {
    name: 'Eclipse', main: '#5254a8', accent: '#ff5c86',
    m: {
      skin: M('#e6b9a6', '#b07a8c'), hair: M('#e6e4f0', '#9d98c0', '#ffffff'), streak: M('#ff5c86', '#b03270'),
      coat: M('#5254a8', '#2d2b66', '#8c8ede'), lining: M('#ff5c86', '#b03270'), inner: M('#2b2740', '#1b162c'), trim: M('#d9dcea', '#8f8fb4'),
      legs: M('#8f88a8', '#5e5480'), boots: M('#2f2a44', '#1d1830', '#655d88'), gloves: M('#ff5c86', '#b03270'),
      metal: M('#d9dcea', '#8f8fb4', '#ffffff'), metal2: M('#d9dcea', '#8f8fb4', '#ffffff'), wood: M('#d9dcea', '#8f8fb4'), glow: M('#ff86a4', '#d63c78', '#ffe0e8'), dark: M('#241c34', '#150f20'),
    },
  },
];

const GAVEL: Palette[] = [
  {
    name: 'Reserve Lot', main: '#1f9a69', accent: '#d42f45',
    m: {
      skin: M('#efb492', '#bd6f78'), hair: M('#e2e5ec', '#9ca0c0'), streak: M('#ffffff', '#c7bfd8'),
      coat: M('#1f9a69', '#15585a', '#56cc98'), lining: M('#d42f45', '#861d49'), inner: M('#d42f45', '#861d49', '#ff6d6d'), trim: M('#f0bd52', '#ab6832'),
      legs: M('#6b6a8c', '#413d6a'), boots: M('#2f263a', '#1c1526', '#74688c'), gloves: M('#fbf6ea', '#b9aecd'),
      metal: M('#f0bd52', '#ab6832', '#ffe9a8'), metal2: M('#c9cfe0', '#7f82aa'), wood: M('#a4582f', '#69313a', '#d48a54'), glow: M('#fff0c4', '#ffd45e'), dark: M('#2a2036', '#1a1226'),
    },
  },
  {
    name: 'Evening Sale', main: '#d8404c', accent: '#ffd66a',
    m: {
      skin: M('#efb492', '#bd6f78'), hair: M('#5e3a2c', '#3a2130'), streak: M('#ffffff', '#c7bfd8'),
      coat: M('#d8404c', '#7f214f', '#ff8078'), lining: M('#e9b54a', '#a7662f'), inner: M('#e9b54a', '#a7662f', '#ffe08c'), trim: M('#f6f2e8', '#b3a8c0'),
      legs: M('#4c4a6e', '#2f2a4c'), boots: M('#f6f2e8', '#b3a8c0', '#ffffff'), gloves: M('#fbf6ea', '#b9aecd'),
      metal: M('#dfe3ee', '#9294b8', '#ffffff'), metal2: M('#c9cfe0', '#7f82aa'), wood: M('#5a3440', '#381f34', '#8d5f66'), glow: M('#fff0c4', '#ffd45e'), dark: M('#2a2036', '#1a1226'),
    },
  },
  {
    name: 'Royal Blue Chip', main: '#4458c8', accent: '#f29ac0',
    m: {
      skin: M('#a4694c', '#6b3f4a'), hair: M('#f4f0e6', '#b2a6bc'), streak: M('#ffffff', '#c7bfd8'),
      coat: M('#4458c8', '#2c2f88', '#7f94f0'), lining: M('#f29ac0', '#ab5890'), inner: M('#f29ac0', '#ab5890', '#ffd0e0'), trim: M('#f0bd52', '#ab6832'),
      legs: M('#dcd8e8', '#928cb4'), boots: M('#4a2c3c', '#2d1a2e', '#80586c'), gloves: M('#fbf6ea', '#b9aecd'),
      metal: M('#f0bd52', '#ab6832', '#ffe9a8'), metal2: M('#c9cfe0', '#7f82aa'), wood: M('#d8c6a4', '#977f8c', '#f6ead0'), glow: M('#fff0c4', '#ffd45e'), dark: M('#2a2036', '#1a1226'),
    },
  },
  {
    name: 'Estate Clearance', main: '#a8743c', accent: '#3f7f74',
    m: {
      skin: M('#f3c6a8', '#c4808a'), hair: M('#e07b3a', '#9c4240'), streak: M('#ffffff', '#c7bfd8'),
      coat: M('#b98448', '#7a4c4c', '#e6b87a'), lining: M('#3f7f74', '#2a4a5a'), inner: M('#3f8f80', '#2a5260', '#78c4b0'), trim: M('#f6e6c0', '#b99f9c'),
      legs: M('#6a4a40', '#432c3a'), boots: M('#3d2a34', '#251724', '#7a5c66'), gloves: M('#f2dfc0', '#b2989c'),
      metal: M('#d9d0bc', '#968a98', '#fffaf0'), metal2: M('#c9cfe0', '#7f82aa'), wood: M('#4a3a50', '#2f2238', '#7a6a84'), glow: M('#fff0c4', '#ffd45e'), dark: M('#2a2036', '#1a1226'),
    },
  },
];

export const PALETTES: Record<FighterId, Palette[]> = { fresnel: FRESNEL, ballast: BALLAST, tourbillon: TOURBILLON, gavel: GAVEL };

/** Effect colours. `main` for the big flat shape, `light` for its hot core, `dark` for the ink-side accent. */
export const OWNER_FX: Record<FighterId, { main: string; light: string; dark: string }> = {
  fresnel: { main: '#ffc847', light: '#fff3c2', dark: '#3a66cc' },
  ballast: { main: '#f07a33', light: '#9df3f5', dark: '#8a3340' },
  tourbillon: { main: '#7ff2c4', light: '#e6fff5', dark: '#b23a98' },
  gavel: { main: '#e2384d', light: '#ffe9b4', dark: '#1f9a69' },
};
