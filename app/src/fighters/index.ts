import type { FighterDefinition } from '../engine/types';
import { adamFighter } from './adam';
import { akoyaFighter } from './akoya';
import { bandoFighter } from './bando';
import { chibaFighter } from './chiba';
import { cosmoFighter } from './cosmo';
import { feiFighter } from './fei';
import { gaolangFighter } from './gaolang';
import { gojoFighter } from './gojo';
import { hanafusaFighter } from './hanafusa';
import { haruoFighter } from './haruo';
import { hatsumiFighter } from './hatsumi';
import { inabaFighter } from './inaba';
import { juliusFighter } from './julius';
import { jurotaFighter } from './jurota';
import { kanedaFighter } from './kaneda';
import { kanohFighter } from './kanoh';
import { kanohMartialFighter } from './kanoh_martial';
import { kanohWuFighter } from './kanoh_wu';
import { karoFighter } from './karo';
import { kiozanFighter } from './kiozan';
import { kiryuFighter } from './kiryu';
import { kogaFighter } from './koga';
import { kurokiFighter } from './kuroki';
import { orochiFighter } from './orochi';
import { kyoFighter } from './kyo';
import { chrisFighter } from './chris';
import { maiFighter } from './mai';
import { kenFighter } from './ken';
import { chunliFighter } from './chunli';
import { bisonFighter } from './bison';
import { retsuFighter } from './retsu';
import { musashiFighter } from './musashi';
import { yujiroFighter } from './yujiro';
import { meguroFighter } from './meguro';
import { mikazuchiFighter } from './mikazuchi';
import { mokichiFighter } from './mokichi';
import { murobuchiFighter } from './murobuchi';
import { mutebaFighter } from './muteba';
import { nezuFighter } from './nezu';
import { nikaidoFighter } from './nikaido';
import { nikoFighter } from './niko';
import { ohmaFighter } from './ohma';
import { okuboFighter } from './okubo';
import { raianFighter } from './raian';
import { raianKureFighter } from './raian_kure';
import { rihitoFighter } from './rihito';
import { rolonFighter } from './rolon';
import { ryuFighter } from './ryu';
import { ryukiFighter } from './ryuki';
import { sawPaingFighter } from './saw_paing';
import { sawadaFighter } from './sawada';
import { sekibayashiFighter } from './sekibayashi';
import { shenFighter } from './shen';
import { sukunaFighter } from './sukuna';
import { diegoFighter } from './diego';
import { dioFighter } from './dio';
import { jotaroFighter } from './jotaro';
import { johnnyFighter } from './johnny';
import { reijiFighter } from './reiji';
import { wakatsukiFighter } from './wakatsuki';
import { yumigahamaFighter } from './yumigahama';
import { yuzuhaFighter } from './yuzuha';
import { sekiroFighter } from './sekiro';
import { ippoFighter } from './ippo';

export const STARTER_FIGHTERS: FighterDefinition[] = [
  ohmaFighter,
  kanohFighter,
  kanohMartialFighter,
  kanohWuFighter,
  kurokiFighter,
  wakatsukiFighter,
  gaolangFighter,
  hatsumiFighter,
  raianFighter,
  raianKureFighter,
  mikazuchiFighter,
  akoyaFighter,
  juliusFighter,
  cosmoFighter,
  meguroFighter,
  murobuchiFighter,
  adamFighter,
  rihitoFighter,
  kiozanFighter,
  sekibayashiFighter,
  chibaFighter,
  nikaidoFighter,
  inabaFighter,
  kiryuFighter,
  bandoFighter,
  nezuFighter,
  mutebaFighter,
  mokichiFighter,
  okuboFighter,
  hanafusaFighter,
  kanedaFighter,
  sawadaFighter,
  sawPaingFighter,
  haruoFighter,
  karoFighter,
  nikoFighter,
  yumigahamaFighter,
  kogaFighter,
  ryukiFighter,
  jurotaFighter,
  rolonFighter,
  feiFighter,
  shenFighter,
  gojoFighter,
  sukunaFighter,
  ryuFighter,
  maiFighter,
  kyoFighter,
  chrisFighter,
  orochiFighter,
  kenFighter,
  chunliFighter,
  bisonFighter,
  retsuFighter,
  diegoFighter,
  dioFighter,
  jotaroFighter,
  johnnyFighter,
  reijiFighter,
  musashiFighter,
  yuzuhaFighter,
  sekiroFighter,
  ippoFighter,
  yujiroFighter,
];

export const FIGHTER_MAP: Record<string, FighterDefinition> = Object.fromEntries(
  STARTER_FIGHTERS.map((f) => [f.id, f]),
);

export const ALL_FIGHTER_IDS: readonly string[] = STARTER_FIGHTERS.map((f) => f.id);

export {
  FIGHTER_METADATA_LIST,
  FIGHTER_METADATA_MAP,
  KAT32_CANONICAL_IDS,
  MECHANIC_TAG_LIST,
  MECHANIC_TAG_META,
  NON_CANON_POOL_EXCLUDED_IDS,
  WORK_META,
  getFighterIdsByMechanicTag,
  getFighterMetadata,
  getFighterVariants,
  getManagedCardEntries,
  getPresetPoolIds,
  validateFighterMetadata,
} from './metadata';
export type {
  FighterMetadata,
  FighterPoolPreset,
  FighterWorkId,
  ManagedCardEntry,
  MechanicTagId,
  MechanicTagMeta,
  WorkMeta,
} from './metadata';
export {
  FIGHTER_STATUS_PROVIDERS,
  getFighterStatusItems,
} from './statusDisplay';
export type {
  FighterDisplayStatusItem,
  FighterStatusKind,
  FighterStatusPlacement,
  FighterStatusProvider,
  FighterStatusTone,
} from './statusDisplay';

export {
  adamFighter,
  akoyaFighter,
  bandoFighter,
  chibaFighter,
  cosmoFighter,
  feiFighter,
  gaolangFighter,
  gojoFighter,
  hanafusaFighter,
  haruoFighter,
  hatsumiFighter,
  inabaFighter,
  juliusFighter,
  jurotaFighter,
  kanedaFighter,
  kanohFighter,
  kanohMartialFighter,
  kanohWuFighter,
  karoFighter,
  kiozanFighter,
  kiryuFighter,
  kogaFighter,
  kurokiFighter,
  maiFighter,
  kyoFighter,
  chrisFighter,
  orochiFighter,
  kenFighter,
  chunliFighter,
  bisonFighter,
  retsuFighter,
  musashiFighter,
  yujiroFighter,
  meguroFighter,
  mikazuchiFighter,
  mokichiFighter,
  murobuchiFighter,
  mutebaFighter,
  nezuFighter,
  nikaidoFighter,
  nikoFighter,
  ohmaFighter,
  okuboFighter,
  raianFighter,
  raianKureFighter,
  rihitoFighter,
  rolonFighter,
  ryuFighter,
  ryukiFighter,
  sawPaingFighter,
  sawadaFighter,
  sekibayashiFighter,
  shenFighter,
  sukunaFighter,
  wakatsukiFighter,
  diegoFighter,
  dioFighter,
  jotaroFighter,
  johnnyFighter,
  reijiFighter,
  yumigahamaFighter,
  yuzuhaFighter,
  sekiroFighter,
  ippoFighter,
};
