// Career names: invented but plausible names for the synthetic world. Each
// region has its own given names and a syllable-built surname generator, so
// surnames are made up rather than taken from real people. A short block list
// keeps well-known real players' surnames out by accident. Clubs, opens,
// sponsors and agencies get invented names too (no real brands or venues).
// Every function takes the random function to use, so the world stays seeded.

// Surnames that must never be generated (real touring players).
const BLOCKED_SURNAMES = new Set([
  'johns', 'waters', 'parenteau', 'tardio', 'staksrud', 'navratil', 'wright', 'kawamoto', 'bright',
  'jardim', 'irvine', 'todd', 'fahey', 'daescu', 'frazier', 'klinger', 'kovalova', 'rohrabacher',
  'sobek', 'jansen', 'arnold', 'patriquin', 'alshon', 'johnson', 'newman', 'mcguffin', 'duong',
  'dawson', 'ignatowich', 'hewett', 'devidze', 'sleeth', 'tellez', 'bolanos', 'truong', 'wilson',
  'black', 'garnett', 'haworth', 'dizon', 'loong', 'kuhn', 'shimabukuro', 'koop', 'bar',
]);

// How many times a generator retries before accepting a repeated name.
const NAME_RETRIES = 40;

// Region pools: given names (m, f) and either syllables for surnames (pre/suf)
// or a list of family names where invented ones would not be plausible.
export const REGIONS = {
  anglo: {
    m: ['James', 'Oliver', 'Liam', 'Noah', 'Ethan', 'Lucas', 'Mason', 'Logan', 'Caleb', 'Owen', 'Henry', 'Jack', 'Ryan', 'Dylan', 'Nathan', 'Aaron', 'Connor', 'Isaac', 'Tyler', 'Miles', 'Grant', 'Reid', 'Felix', 'Jude', 'Theo', 'Callum', 'Rhys', 'Declan', 'Wesley', 'Spencer'],
    f: ['Emma', 'Olivia', 'Ava', 'Mia', 'Chloe', 'Grace', 'Lily', 'Hannah', 'Zoe', 'Ella', 'Abigail', 'Harper', 'Maddie', 'Ruby', 'Isla', 'Sophie', 'Freya', 'Tessa', 'Paige', 'Megan', 'Leah', 'Holly', 'Erin', 'Kate', 'Jade', 'Amber', 'Brooke', 'Claire', 'Daisy', 'Imogen'],
    pre: ['Ash', 'Brad', 'Brook', 'Carl', 'Clay', 'Cole', 'Dun', 'Ell', 'Fair', 'Fen', 'Gar', 'Hal', 'Hart', 'Hol', 'Kel', 'Kings', 'Lang', 'Mar', 'Mel', 'Nor', 'Pem', 'Rad', 'Red', 'Ross', 'Stan', 'Thorn', 'Wes', 'Whit', 'Win', 'York'],
    suf: ['ford', 'ley', 'ton', 'well', 'wick', 'by', 'combe', 'field', 'more', 'stead', 'worth', 'ridge', 'dale', 'brook', 'hurst', 'wood', 'gate', 'ham'],
  },
  hispanic: {
    m: ['Mateo', 'Santiago', 'Diego', 'Javier', 'Alejandro', 'Pablo', 'Andres', 'Carlos', 'Miguel', 'Rafael', 'Emilio', 'Tomas', 'Joaquin', 'Ruben', 'Iker', 'Adrian', 'Hugo', 'Marco', 'Sergio', 'Bruno', 'Ivan', 'Gael', 'Nico', 'Rodrigo', 'Alvaro'],
    f: ['Lucia', 'Sofia', 'Valentina', 'Camila', 'Martina', 'Elena', 'Paula', 'Carmen', 'Daniela', 'Ines', 'Alba', 'Irene', 'Julia', 'Mariana', 'Renata', 'Ximena', 'Lola', 'Noa', 'Clara', 'Adriana', 'Gabriela', 'Pilar', 'Rocio', 'Marta', 'Nerea'],
    pre: ['Al', 'Bal', 'Bar', 'Cas', 'Cor', 'Esc', 'Fer', 'Gal', 'Ech', 'Lor', 'Mar', 'Mol', 'Mon', 'Ort', 'Pal', 'Quin', 'Ros', 'Sal', 'Ser', 'Tor', 'Val', 'Ver', 'Zar', 'Rib', 'Nav'],
    suf: ['aga', 'ando', 'ares', 'azo', 'edo', 'ero', 'ez', 'illa', 'ino', 'ona', 'eda', 'ura', 'ado', 'eras', 'ides', 'ano'],
  },
  lusophone: {
    m: ['Joao', 'Pedro', 'Gabriel', 'Rafael', 'Thiago', 'Lucas', 'Mateus', 'Bruno', 'Caio', 'Davi', 'Felipe', 'Gustavo', 'Henrique', 'Igor', 'Leandro', 'Murilo', 'Otavio', 'Rodrigo', 'Vitor', 'Enzo'],
    f: ['Ana', 'Beatriz', 'Camila', 'Larissa', 'Mariana', 'Juliana', 'Leticia', 'Fernanda', 'Gabriela', 'Isabela', 'Luana', 'Rafaela', 'Bianca', 'Carolina', 'Helena', 'Livia', 'Manuela', 'Natalia', 'Yasmin', 'Clara'],
    pre: ['Alv', 'Bar', 'Bran', 'Cam', 'Car', 'Cos', 'Fon', 'Gou', 'Lac', 'Mach', 'Mor', 'Nog', 'Pin', 'Ram', 'Ribe', 'Sant', 'Tav', 'Teix', 'Vas', 'Viei'],
    suf: ['ado', 'eira', 'elo', 'inho', 'ares', 'oso', 'anha', 'ata', 'ilho', 'ena', 'osa', 'ino'],
  },
  french: {
    m: ['Louis', 'Hugo', 'Arthur', 'Jules', 'Gabriel', 'Leo', 'Raphael', 'Nathan', 'Mathis', 'Theo', 'Antoine', 'Baptiste', 'Clement', 'Etienne', 'Florian', 'Julien', 'Maxime', 'Quentin', 'Romain', 'Victor'],
    f: ['Camille', 'Chloe', 'Manon', 'Lea', 'Ines', 'Jeanne', 'Louise', 'Margaux', 'Juliette', 'Elise', 'Amelie', 'Celine', 'Lucie', 'Oceane', 'Pauline', 'Sarah', 'Solene', 'Zoe', 'Clemence', 'Mathilde'],
    pre: ['Beau', 'Bel', 'Bon', 'Char', 'Dar', 'Du', 'Fon', 'Gar', 'La', 'Lef', 'Mar', 'Mont', 'Roch', 'Ser', 'Tal', 'Ver', 'Bou', 'Cha', 'Gir', 'Mor'],
    suf: ['champ', 'court', 'eau', 'elle', 'et', 'ier', 'in', 'ois', 'on', 'ville', 'lan', 'mont', 'ard', 'ot', 'oux'],
  },
  german: {
    m: ['Lukas', 'Jonas', 'Felix', 'Leon', 'Paul', 'Elias', 'Finn', 'Noah', 'Ben', 'Moritz', 'Jakob', 'Niklas', 'Tobias', 'Julian', 'Florian', 'Sebastian', 'Matthias', 'Stefan', 'Kai', 'Timo'],
    f: ['Lena', 'Mia', 'Hannah', 'Emma', 'Sophie', 'Lea', 'Marie', 'Laura', 'Anna', 'Clara', 'Johanna', 'Katharina', 'Lisa', 'Nina', 'Paula', 'Greta', 'Frieda', 'Jana', 'Svenja', 'Carla'],
    pre: ['Brand', 'Eich', 'Fal', 'Gries', 'Hart', 'Holz', 'Kess', 'Lind', 'Mohr', 'Neu', 'Rein', 'Schaf', 'Stein', 'Vogt', 'Wald', 'Weid', 'Ber', 'Engel', 'Kraft', 'Roth'],
    suf: ['bach', 'berg', 'er', 'feld', 'hof', 'inger', 'mann', 'meier', 'ner', 'ried', 'stadt', 'ler', 'hardt', 'wald'],
  },
  italian: {
    m: ['Lorenzo', 'Matteo', 'Leonardo', 'Francesco', 'Alessandro', 'Andrea', 'Gabriele', 'Riccardo', 'Tommaso', 'Edoardo', 'Giulio', 'Marco', 'Luca', 'Davide', 'Simone', 'Pietro', 'Filippo', 'Nicolo', 'Emanuele', 'Stefano'],
    f: ['Giulia', 'Sofia', 'Aurora', 'Alice', 'Ginevra', 'Emma', 'Giorgia', 'Beatrice', 'Chiara', 'Martina', 'Francesca', 'Elisa', 'Sara', 'Valentina', 'Noemi', 'Arianna', 'Camilla', 'Ilaria', 'Bianca', 'Federica'],
    pre: ['Bel', 'Cal', 'Fer', 'Gal', 'Lom', 'Mar', 'Mor', 'Ross', 'San', 'Ter', 'Vit', 'Bar', 'Cas', 'Del', 'Fab', 'Gior', 'Man', 'Pel', 'Ric', 'Ser'],
    suf: ['ardi', 'ello', 'etti', 'ini', 'one', 'ucci', 'ani', 'ato', 'esi', 'illo', 'otti', 'ana', 'ieri'],
  },
  nordic: {
    m: ['Erik', 'Lars', 'Oskar', 'Axel', 'Emil', 'Viktor', 'Anton', 'Filip', 'Hugo', 'Isak', 'Johan', 'Linus', 'Magnus', 'Nils', 'Olle', 'Rasmus', 'Sigge', 'Ture', 'Vidar', 'Elias'],
    f: ['Astrid', 'Ebba', 'Elsa', 'Freja', 'Ida', 'Ingrid', 'Klara', 'Linnea', 'Maja', 'Saga', 'Signe', 'Tilda', 'Vera', 'Alva', 'Elin', 'Hanna', 'Josefin', 'Liv', 'Moa', 'Wilma'],
    pre: ['Ahl', 'Berg', 'Dahl', 'Ek', 'Hag', 'Holm', 'Lind', 'Lund', 'Nord', 'Sand', 'Sko', 'Vik', 'Fors', 'Bjor', 'Alm', 'Ny', 'Sjo', 'Wall', 'Ros', 'Ham'],
    suf: ['berg', 'gren', 'lund', 'qvist', 'strom', 'vall', 'by', 'dal', 'man', 'sten', 'holm', 'ling', 'ander'],
  },
  westafrican: {
    m: ['Chinedu', 'Emeka', 'Tunde', 'Femi', 'Kwame', 'Kofi', 'Yaw', 'Ade', 'Obinna', 'Segun', 'Uche', 'Ifeanyi', 'Kelechi', 'Babajide', 'Olu', 'Tobi', 'Ayo', 'Dayo', 'Nnamdi', 'Chidi'],
    f: ['Adaeze', 'Amara', 'Chiamaka', 'Folake', 'Funmi', 'Ngozi', 'Nkechi', 'Temi', 'Yetunde', 'Zainab', 'Abena', 'Ama', 'Efua', 'Ifeoma', 'Kemi', 'Lola', 'Ronke', 'Simi', 'Tolu', 'Uzo'],
    pre: ['Ade', 'Ako', 'Bam', 'Chi', 'Eze', 'Ife', 'Kwa', 'Nna', 'Obi', 'Olu', 'Osa', 'Uche', 'Ola', 'Oke', 'Ogu', 'Eme', 'Agu', 'Iwu', 'Ono'],
    suf: ['bayo', 'dele', 'kwu', 'mide', 'nna', 'oye', 'tunde', 'wale', 'ma', 'emi', 'gbe', 'nde', 'chukwu', 'for', 'ike'],
  },
  southasian: {
    m: ['Arjun', 'Rohan', 'Vikram', 'Aditya', 'Karan', 'Nikhil', 'Rahul', 'Siddharth', 'Varun', 'Ishaan', 'Kabir', 'Dev', 'Aarav', 'Pranav', 'Ravi', 'Sameer', 'Tarun', 'Yash', 'Amit', 'Neel'],
    f: ['Priya', 'Ananya', 'Diya', 'Ishita', 'Kavya', 'Meera', 'Neha', 'Pooja', 'Riya', 'Saanvi', 'Tara', 'Aditi', 'Anika', 'Divya', 'Isha', 'Lakshmi', 'Nisha', 'Rhea', 'Shreya', 'Zara'],
    pre: ['Agar', 'Bhat', 'Chand', 'Desh', 'Gup', 'Josh', 'Kap', 'Mal', 'Nar', 'Pat', 'Rag', 'Sab', 'Thak', 'Var', 'Kul', 'Mukh', 'Sri', 'Iyen', 'Red', 'Bas'],
    suf: ['awal', 'ani', 'ar', 'ekar', 'oor', 'wala', 'ia', 'an', 'ath', 'kar', 'endra', 'alu', 'ey'],
  },
  japanese: {
    m: ['Haruto', 'Yuto', 'Sota', 'Riku', 'Kaito', 'Ren', 'Hinata', 'Takumi', 'Daiki', 'Kenta', 'Shota', 'Yuki', 'Ryota', 'Kazuki', 'Naoki', 'Hayato', 'Sho', 'Taiga', 'Kota', 'Ryo'],
    f: ['Yui', 'Hina', 'Aoi', 'Sakura', 'Rin', 'Mei', 'Yuna', 'Akari', 'Mio', 'Koharu', 'Nanami', 'Saki', 'Ayaka', 'Haruka', 'Misaki', 'Natsuki', 'Riko', 'Emi', 'Kana', 'Yuka'],
    pre: ['Aka', 'Fuji', 'Hara', 'Hoshi', 'Ishi', 'Kawa', 'Kita', 'Matsu', 'Mizu', 'Mori', 'Naka', 'Oka', 'Saka', 'Taka', 'Yama', 'Yoshi', 'Hira', 'Kuro', 'Shira', 'Uchi'],
    suf: ['bayashi', 'da', 'gawa', 'hara', 'kawa', 'mura', 'moto', 'no', 'oka', 'saki', 'shima', 'ta', 'uchi', 'zaki', 'sawa', 'yama'],
  },
  chinese: {
    // given names are built from two syllables; family names are common ones
    syl: ['Wei', 'Jun', 'Hao', 'Jie', 'Ming', 'Kai', 'Yong', 'Zhi', 'Hong', 'Cheng', 'Rui', 'Jian', 'Yi', 'Xuan', 'Lin', 'Hui', 'Shan', 'Mei', 'Ying', 'Qing', 'Xin', 'Yu'],
    m: ['Ryan', 'Marcus', 'Darren', 'Gavin', 'Jonathan', 'Ethan', 'Bryan', 'Shawn', 'Kelvin', 'Ian'],
    f: ['Rachel', 'Charmaine', 'Joanne', 'Michelle', 'Vanessa', 'Cheryl', 'Sharon', 'Valerie', 'Irene', 'Grace'],
    family: ['Tan', 'Lim', 'Lee', 'Ng', 'Ong', 'Wong', 'Goh', 'Chua', 'Chan', 'Koh', 'Teo', 'Ang', 'Yeo', 'Tay', 'Ho', 'Low', 'Sim', 'Chong', 'Toh', 'Seah'],
  },
  malay: {
    m: ['Ahmad', 'Aiman', 'Faiz', 'Hafiz', 'Haziq', 'Irfan', 'Iskandar', 'Luqman', 'Rizwan', 'Syafiq', 'Danial', 'Amir', 'Imran', 'Khairul', 'Zulkifli'],
    f: ['Aisyah', 'Nurul', 'Siti', 'Farah', 'Hani', 'Izzah', 'Liyana', 'Nadia', 'Qistina', 'Sofea', 'Syahira', 'Amira', 'Alya', 'Dania', 'Insyirah'],
    family: ['Rahman', 'Ismail', 'Hassan', 'Yusof', 'Osman', 'Salleh', 'Razak', 'Hamid', 'Jamal', 'Kamal', 'Karim', 'Latif', 'Mahmud', 'Nasir', 'Rashid'],
  },
  filipino: {
    m: ['Miguel', 'Paolo', 'Joshua', 'Carlo', 'Marco', 'Rafael', 'Gabriel', 'Angelo', 'Jerome', 'Kevin', 'Mark', 'Rico', 'Jun', 'Enzo', 'Lorenzo'],
    f: ['Maria', 'Angelica', 'Patricia', 'Kristine', 'Camille', 'Bea', 'Andrea', 'Nicole', 'Joanna', 'Mika', 'Trisha', 'Bianca', 'Rhea', 'Ella', 'Jasmine'],
    pre: ['Bau', 'Dimag', 'Mag', 'Mal', 'Pang', 'Sang', 'Tala', 'Bal', 'Lacs', 'Ma', 'Dela', 'Agu', 'Bun', 'Cata'],
    suf: ['tista', 'iba', 'sino', 'anan', 'ulong', 'andang', 'ang', 'ino', 'amon', 'lan', 'ingan', 'ayo'],
  },
};

const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function surname(rng, region) {
  const r = REGIONS[region];
  if (r.family) return pick(rng, r.family);
  for (let i = 0; i < NAME_RETRIES; i++) {
    const pre = pick(rng, r.pre);
    let suf = pick(rng, r.suf);
    // avoid a doubled letter run such as "Hallley"
    if (pre.slice(-1).toLowerCase() === suf.charAt(0) && pre.slice(-2, -1).toLowerCase() === suf.charAt(0)) suf = suf.slice(1);
    const s = cap(pre) + suf;
    if (!BLOCKED_SURNAMES.has(s.toLowerCase())) return s;
  }
  return pick(rng, r.pre) + 'son';
}

function givenName(rng, region, gender) {
  const r = REGIONS[region];
  if (r.syl && rng() < 0.55) {
    const a = pick(rng, r.syl);
    let b = pick(rng, r.syl);
    if (b === a) b = pick(rng, r.syl);
    return a + b.toLowerCase();
  }
  return pick(rng, gender === 'f' ? r.f : r.m);
}

// One full name, unique within `taken` (a Set the caller keeps).
export function makeName(rng, region, gender, taken = null) {
  let name = '';
  for (let i = 0; i < NAME_RETRIES; i++) {
    name = `${givenName(rng, region, gender)} ${surname(rng, region)}`;
    if (!taken || !taken.has(name)) break;
  }
  if (taken) taken.add(name);
  return name;
}

// The name printed on a shirt: the surname, as kits show it.
export const shirtName = (name) => String(name).split(' ').pop();

export const isBlockedSurname = (s) => BLOCKED_SURNAMES.has(String(s).toLowerCase());

// ---------------------------------------------------------------- places and organisations

const PLACE_PRE = ['North', 'South', 'East', 'West', 'Oak', 'Elm', 'Ash', 'Cedar', 'Maple', 'Pine', 'Willow', 'Stone', 'River', 'Lake', 'Bay', 'Harbour', 'Mill', 'Fox', 'Hawk', 'Swan', 'Silver', 'Copper', 'Iron', 'Red', 'Blue', 'Green', 'High', 'Fair', 'Bright', 'Salt', 'Thorn', 'Wren'];
const PLACE_SUF = ['gate', 'field', 'brook', 'vale', 'wood', 'ford', 'haven', 'mere', 'side', 'port', 'bridge', 'crest', 'moor', 'hill', 'dale', 'shore', 'view', 'point', 'wick', 'stead'];
const CLUB_TYPES = ['Pickleball Club', 'Paddle Club', 'PC', 'Racquet Club', 'Sports Club'];

// An invented place-like word such as "Willowmere".
export function placeName(rng, taken = null) {
  let s = '';
  for (let i = 0; i < NAME_RETRIES; i++) {
    s = pick(rng, PLACE_PRE) + pick(rng, PLACE_SUF);
    if (!taken || !taken.has(s)) break;
  }
  if (taken) taken.add(s);
  return s;
}

// A club: "Willowmere Paddle Club" plus a short name for tables.
export function clubName(rng, taken) {
  const place = placeName(rng, taken);
  const type = pick(rng, CLUB_TYPES);
  return { name: `${place} ${type}`, short: place.slice(0, 12) };
}

// Open names are invented places plus an event word.
const OPEN_WORDS = ['Open', 'Open', 'Classic', 'Championships', 'Open', 'Masters'];
export function openName(rng, taken) {
  const place = placeName(rng, taken);
  return `${place} ${pick(rng, OPEN_WORDS)}`;
}

// Invented sponsor brands: one made-up word plus what they make.
const BRAND_A = ['Kestrel', 'Tidewick', 'Corvane', 'Ambergrove', 'Halcyra', 'Brisko', 'Velmora', 'Quillfield', 'Rookline', 'Saltera', 'Ostrava', 'Lumenta', 'Driftmere', 'Pellwick', 'Norvista', 'Cindral', 'Fennimar', 'Zephyrine', 'Marlowe', 'Torvane', 'Glimmerton', 'Hollowell', 'Paxford', 'Wyncrest'];
export const SPONSOR_CATEGORIES = {
  paddles: { word: 'Paddles', gear: 'paddle' },
  footwear: { word: 'Footwear', gear: 'shoes' },
  apparel: { word: 'Sportswear', gear: 'kit' },
  drinks: { word: 'Hydration', gear: null },
  nutrition: { word: 'Nutrition', gear: null },
  eyewear: { word: 'Eyewear', gear: 'band' },
  watches: { word: 'Timepieces', gear: null },
  finance: { word: 'Savings Bank', gear: null },
  travel: { word: 'Air', gear: null },
  telecom: { word: 'Mobile', gear: null },
};
// `taken` holds brand words already used, so every sponsor is a different brand.
export function sponsorName(rng, category, taken) {
  let brand = '';
  for (let i = 0; i < NAME_RETRIES; i++) {
    brand = pick(rng, BRAND_A);
    if (!taken || !taken.has(brand)) break;
  }
  if (taken) taken.add(brand);
  return `${brand} ${SPONSOR_CATEGORIES[category].word}`;
}

// Agencies: the agent's surname plus a firm word.
const AGENCY_WORDS = ['Sports Management', 'Athlete Group', 'Partners', 'Talent', 'Representation'];
export const agencyName = (rng, personName) => `${shirtName(personName)} ${pick(rng, AGENCY_WORDS)}`;
