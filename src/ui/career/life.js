// The Career tabs for the athlete's life and the world around them. A tab
// appears only once its system has been revealed (src/career/unlocks.js ids).
import { BodyTab } from './life-body.js';
import { StaffTab } from './life-staff.js';
import { AgentTab } from './life-agent.js';
import { ClubTab } from './life-club.js';
import { NationalTab } from './life-national.js';
import { PeopleTab } from './life-people.js';
import { AnalystTab } from './life-analyst.js';
import { AcademyTab, AuctionsTab } from './life-academy.js';

export const LifeTabs = [
  { id: 'body', label: 'Body', system: 'body', Screen: BodyTab },
  { id: 'staff', label: 'Team', system: 'staff', Screen: StaffTab },
  { id: 'analyst', label: 'Analyst', system: 'analyst', Screen: AnalystTab },
  { id: 'agent', label: 'Agent', system: 'agents', Screen: AgentTab },
  { id: 'club', label: 'Club', system: 'clubs', Screen: ClubTab },
  { id: 'national', label: 'National', system: 'national', Screen: NationalTab },
  { id: 'people', label: 'People', system: 'relationships', Screen: PeopleTab },
  { id: 'academy', label: 'Academy', system: 'academy', Screen: AcademyTab },
  { id: 'auctions', label: 'Auctions', system: 'auctions', Screen: AuctionsTab },
];
