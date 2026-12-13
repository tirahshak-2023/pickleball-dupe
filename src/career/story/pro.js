// The Pro world's story moments (career progression Slice 5, design 2026-12-12 §9.14, §9.16–9.23): club life and
// transfers, staff (club.js); body, sponsors and people (pro-life.js); rivals, press and the mind (press.js).
import * as Club from './club.js';
import * as Life from './pro-life.js';
import * as Press from './press.js';
export const proMoments = [Club.clubMoments, Life.proLifeMoments, Press.pressMoments].every(Boolean);
