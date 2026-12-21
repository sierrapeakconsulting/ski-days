// Ski Days — settings. This is the only file you need to edit.
// These values are NOT secrets: the database's security rules (RLS) protect your data,
// and only a signed-in user can read or write.
window.SKI_CONFIG = {
  // Supabase > Project Settings > API (or "Connect"): Project URL
  supabaseUrl: "https://pyowirhyqwpqfcylhldz.supabase.co",

  // Supabase > Project Settings > API Keys: the "publishable" key (or legacy "anon public" key)
  supabaseKey: "sb_publishable_-KjQUdSwZJkznag93ZEsCA_zVGpz5YH",

  // The family, in the order they appear on screen
  people: ["Sarah", "Dave", "Terra", "Vander"],

  // Resort buttons on the Log screen. Ones you type under "Other…" get added automatically.
  resorts: ["Alpine", "Palisades", "TC", "Diamond Peak", "Sugar Bowl"],

  // Used for the "with kids / without kids" counts on the Tally screen
  me: "Dave",
  kids: ["Terra", "Vander"],

  // Season runs from this month (1 = Jan). 7 = July, so a season is Jul 1 – Jun 30.
  seasonStartMonth: 7
};
