export type ThemeId = 'dark-blue' | 'red' | 'dark' | 'light';
export type EducationLevel = 'SD' | 'SMP' | 'SMA' | 'Perguruan Tinggi';
export type LearningMethod = 'Visual' | 'Membaca' | 'Mendengarkan' | 'Praktik Langsung' | 'Diskusi' | 'Kombinasi';
export type UserRole = 'user' | 'moderator' | 'admin' | 'super_admin';
export type TutorPersonaId = 'bu_elina' | 'kak_handi';
export type ExplanationModeId =
  | 'super_simple'
  | 'step_by_step'
  | 'deep_learning'
  | 'analogy'
  | 'academic'
  | 'socratic'
  | 'practical';
export type RoomFeatureId = 'tutor' | 'debate' | 'research' | 'real_life';

export type AppRoute =
  | 'beranda'
  | 'belajar'
  | 'ai-tutor'
  | 'knowledge-vault'
  | 'kuis'
  | 'jadwal'
  | 'analisis'
  | 'komunitas'
  | 'leaderboard'
  | 'sertifikat'
  | 'review'
  | 'profil'
  | 'pengaturan'
  | 'admin';

export interface LearningDiagnostic {
  educationLevel: EducationLevel;
  gradeOrSemester: string;
  favoriteSubjects: string[];
  difficultSubjects: string[];
  availableTimePerDay: string;
  favoriteStudyTime: string;
  comfortableDurationMinutes: number;
  preferredLocation: string;
  preferredMethod: LearningMethod;
  studyHabits: string;
  academicGoal: string;
  shortTermTarget: string;
  longTermTarget: string;
  techComfort: 'Pemula' | 'Menengah' | 'Mahir';
}

export interface UserProfile {
  uid: string;
  displayName: string;
  username: string;
  studentId: string;
  educationLevel?: EducationLevel;
  gradeOrSemester?: string;
  city?: string;
  regency?: string;
  province?: string;
  bio?: string;
  avatarUrl?: string;
  theme?: ThemeId;
  role: UserRole;
  xp: number;
  level: string;
  streakDays: number;
  longestStreak?: number;
  lastActiveDate?: string;
  totalStudyMinutes?: number;
  totalDocuments?: number;
  totalQuizzes?: number;
  onboardingCompleted: boolean;
  soundEnabled?: boolean;
  hidePublicIdentity?: boolean;
  lastDailyRewardDate?: string;
  lastWeeklyRewardWeek?: string;
  activeProfileTheme?: string;
  ownedProfileThemes?: string[];
  diagnostic?: LearningDiagnostic;
  badges?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  birthDayMonth?: string;
  institution?: string;
  emailNotifications?: boolean;
  marketingOptIn?: boolean;
  studyReminderTime?: string;
  updatedAt?: unknown;
}

export interface KnowledgeConcept {
  label: string;
  definition: string;
  formula: string;
  relatedLabels: string[];
}

export interface KnowledgeDocument {
  id: string;
  uid: string;
  title: string;
  subject: string;
  educationLevel?: string;
  language?: string;
  sourceType: 'pdf' | 'docx' | 'pptx' | 'xlsx' | 'image' | 'text' | 'topic';
  fileName?: string;
  fileSize?: number;
  summary: string;
  deepExplanation?: string;
  sourceExcerpt?: string;
  learningObjectives?: string[];
  concepts?: KnowledgeConcept[];
  tags?: string[];
  flashcards?: Array<{ front: string; back: string }>;
  mindMap?: {
    center: string;
    branches: Array<{ title: string; children: string[] }>;
  };
  references?: Array<{ section: string; excerpt: string }>;
  masteryScore?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface KnowledgeNode {
  id: string;
  uid: string;
  label: string;
  subject: string;
  definition?: string;
  formula?: string;
  documentId?: string;
  relatedLabels?: string[];
  mastery: number;
  createdAt?: unknown;
}

export interface AiMemoryItem {
  id: string;
  uid: string;
  subject: string;
  topic: string;
  understoodConcepts: string;
  needsPractice: string;
  recommendedAction?: string;
  updatedAt?: unknown;
}

export interface TutorSession {
  id: string;
  uid: string;
  persona: TutorPersonaId;
  mode: ExplanationModeId;
  title: string;
  documentId?: string;
  roomFeature?: RoomFeatureId;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TutorMessage {
  id: string;
  uid: string;
  sender: 'user' | 'ai';
  persona?: TutorPersonaId;
  content: string;
  createdAt?: unknown;
}

export interface QuizQuestion {
  id: string;
  questionType: 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';
  difficulty: 'Mudah' | 'Sedang' | 'Sulit' | 'HOTS';
  competency: string;
  indicator: string;
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  commonMisconception: string;
  sourceReference: string;
}

export interface QuizRecord {
  id: string;
  uid: string;
  title: string;
  subject: string;
  quizType: 'daily' | 'weekly' | 'topic' | 'chapter' | 'random' | 'practice_exam' | 'hots' | 'essay';
  difficulty: 'Mudah' | 'Sedang' | 'Sulit' | 'HOTS';
  documentId?: string;
  questions: QuizQuestion[];
  answers?: Record<string, string>;
  score?: number;
  correctCount?: number;
  totalQuestions?: number;
  diagnosticFeedback?: string;
  weakConcepts?: string[];
  status: 'in_progress' | 'completed';
  createdAt?: unknown;
  completedAt?: unknown;
}

export interface StudySchedule {
  id: string;
  uid: string;
  title: string;
  subject: string;
  documentId?: string;
  scheduledDate: string;
  scheduledTime?: string;
  durationMinutes: number;
  kind: 'daily_target' | 'spaced_repetition' | 'weekly_eval' | 'custom';
  repetitionIntervalDays?: number;
  confidence?: number;
  completed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserNote {
  id: string;
  uid: string;
  documentId?: string;
  title: string;
  content: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserNotification {
  id: string;
  uid: string;
  title: string;
  body: string;
  category: 'reminder' | 'reward' | 'certificate' | 'community' | 'analysis' | 'system';
  read: boolean;
  createdAt?: unknown;
}

export interface LeaderboardEntry {
  uid: string;
  username: string;
  avatarUrl?: string;
  city?: string;
  regency?: string;
  province?: string;
  xp: number;
  weeklyXp?: number;
  monthlyXp?: number;
  level: string;
  badgesCount?: number;
  isPublic: boolean;
  updatedAt?: unknown;
}

export interface AdminLeaderboardEntry {
  uid: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  city?: string;
  regency?: string;
  province?: string;
  role: 'admin' | 'super_admin';
  xp: number;
  weeklyXp?: number;
  monthlyXp?: number;
  level: string;
  badgesCount?: number;
  updatedAt?: unknown;
}

export interface CertificateRecord {
  certId: string;
  uid: string;
  recipientName: string;
  studentId: string;
  periodLabel: string;
  achievementTitle: string;
  totalActivities: number;
  issuedAt?: unknown;
}

export interface CommunityRoom {
  id: string;
  slug: string;
  name: string;
  subject: string;
  description?: string;
  avatarUrl?: string;
  isPublic: boolean;
  createdAt?: unknown;
}

export interface CommunityMessage {
  id: string;
  uid: string;
  roomId: string;
  authorName: string;
  authorLevel?: string;
  authorAvatarUrl?: string;
  authorProfileTheme?: string;
  content: string;
  replyToId?: string;
  isAiAssistant: boolean;
  isDeleted: boolean;
  likesCount: number;
  createdAt?: unknown;
}

export interface CommunityPoll {
  id: string;
  roomId: string;
  createdByUid: string;
  question: string;
  description?: string;
  options: string[];
  isOpen: boolean;
  createdAt?: unknown;
}

export interface PollVote {
  uid: string;
  optionIndex: number;
  updatedAt?: unknown;
}

export interface ReviewItem {
  id: string;
  uid: string;
  authorName: string;
  authorLevel?: string;
  rating: number;
  category: 'pengalaman' | 'saran' | 'kritik' | 'bug';
  content: string;
  adminResponse?: string;
  isPublic: boolean;
  createdAt?: unknown;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  kind: 'announcement' | 'faq' | 'update_poll';
  pollQuestion?: string;
  pollOptions?: string[];
  isPublished: boolean;
  createdAt?: unknown;
}

export interface AdminLetter {
  id: string;
  uid: string;
  senderName: string;
  senderUsername?: string;
  subject: string;
  message: string;
  status: 'unread' | 'read';
  createdAt?: unknown;
}
