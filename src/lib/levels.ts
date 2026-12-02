export interface LevelDefinition {
  name: string;
  minXp: number;
  maxXp: number;
}

export const LEVELS: LevelDefinition[] = [
  { name: 'Beginner', minXp: 0, maxXp: 199 },
  { name: 'Explorer', minXp: 200, maxXp: 499 },
  { name: 'Learner', minXp: 500, maxXp: 999 },
  { name: 'Scholar', minXp: 1000, maxXp: 1999 },
  { name: 'Achiever', minXp: 2000, maxXp: 3499 },
  { name: 'Master', minXp: 3500, maxXp: 5999 },
  { name: 'Grand Scholar', minXp: 6000, maxXp: 1000000 },
];

export function getLevelForXp(xp: number): LevelDefinition {
  return (
    LEVELS.find((lvl) => xp >= lvl.minXp && xp <= lvl.maxXp) ??
    LEVELS[LEVELS.length - 1]
  );
}

export interface BadgeMeta {
  id: string;
  title: string;
  description: string;
  criteria: string;
}

export const BADGE_CATALOG: BadgeMeta[] = [
  {
    id: 'first_step',
    title: 'First Step',
    description: 'Menyelesaikan diagnostik awal dan memulai perjalanan belajar.',
    criteria: 'Selesaikan diagnostik BelajarKuy',
  },
  {
    id: 'knowledge_seeker',
    title: 'Knowledge Seeker',
    description: 'Menambahkan materi pertama ke Knowledge Vault pribadi.',
    criteria: 'Proses minimal 1 materi belajar',
  },
  {
    id: 'consistent_learner',
    title: 'Consistent Learner',
    description: 'Belajar rutin tanpa menyerah selama 3 hari berturut-turut.',
    criteria: 'Streak aktif ≥ 3 hari',
  },
  {
    id: 'quiz_champion',
    title: 'Quiz Champion',
    description: 'Meraih skor evaluasi 85% atau lebih pada kuis adaptif.',
    criteria: 'Skor kuis ≥ 85',
  },
  {
    id: 'critical_thinker',
    title: 'Critical Thinker',
    description: 'Aktif berdiskusi dan menguji pemahaman bersama AI Tutor.',
    criteria: 'Selesaikan sesi diskusi dengan Bu Elina atau Kak Handi',
  },
  {
    id: 'community_helper',
    title: 'Community Helper',
    description: 'Berbagi pertanyaan atau membantu teman di ruang komunitas.',
    criteria: 'Berpartisipasi di ruang komunitas',
  },
  {
    id: 'monthly_achiever',
    title: 'Monthly Achiever',
    description: 'Mencapai konsistensi belajar bermakna untuk sertifikat digital.',
    criteria: 'Kumpulkan ≥ 1500 XP atau ≥ 10 aktivitas bermakna',
  },
];

export const SUBJECT_CHANNELS = [
  { slug: 'matematika', name: 'Matematika', subject: 'Matematika', description: 'Aljabar, geometri, kalkulus, dan pemecahan soal cerita.' },
  { slug: 'ipa', name: 'IPA Terpadu', subject: 'IPA', description: 'Sains dasar untuk SD dan SMP dengan eksperimen konsep.' },
  { slug: 'ips', name: 'IPS & Sosial', subject: 'IPS', description: 'Sejarah, geografi, sosiologi, dan dinamika masyarakat.' },
  { slug: 'bahasa-indonesia', name: 'Bahasa Indonesia', subject: 'Bahasa Indonesia', description: 'Tata bahasa, literasi bacaan, dan penulisan karya.' },
  { slug: 'bahasa-inggris', name: 'Bahasa Inggris', subject: 'Bahasa Inggris', description: 'Grammar, reading comprehension, dan academic writing.' },
  { slug: 'informatika', name: 'Informatika & Coding', subject: 'Informatika', description: 'Algoritma, struktur data, dan logika komputasi.' },
  { slug: 'ekonomi', name: 'Ekonomi & Akuntansi', subject: 'Ekonomi', description: 'Mikroekonomi, makroekonomi, dan literasi keuangan.' },
  { slug: 'fisika', name: 'Fisika', subject: 'Fisika', description: 'Mekanika, termodinamika, optik, dan listrik magnet.' },
  { slug: 'kimia', name: 'Kimia', subject: 'Kimia', description: 'Stoikiometri, ikatan kimia, reaksi, dan kimia organik.' },
  { slug: 'biologi', name: 'Biologi', subject: 'Biologi', description: 'Sel, genetika, fisiologi, dan ekosistem.' },
  { slug: 'perguruan-tinggi', name: 'Perguruan Tinggi', subject: 'Perguruan Tinggi', description: 'Diskusi mata kuliah kampus lintas jurusan.' },
  { slug: 'skripsi-penelitian', name: 'Skripsi & Penelitian', subject: 'Skripsi & Penelitian', description: 'Metodologi, rumusan masalah, dan olah data riset.' },
];
