/* =========================================================
   GRAMMY ADMIN — SETTINGS
   ---------------------------------------------------------
   Keep this in sync with the public site's js/config.js:
   same room ids and plan ids. Only the database values
   (occupied beds, prices, private-room switch) change live.
   ========================================================= */

window.ADMIN_CONFIG = {
  /* Same Supabase project as the public site.
     supabaseAnonKey: the PUBLIC "anon" key only — never service_role. */
  backend: {
    supabaseUrl: "",
    supabaseAnonKey: ""
  },

  /* TEST LOGIN — used only while supabaseUrl is empty.
     Remove this block before publishing the admin page. */
  demo: {
    email: "hoseindodangeh@gmail.com",
    password: "1"
  },

  /* Link to the public site, shown in the admin header */
  siteUrl: "",

  currency: "$",

  rooms: [
    { id: "01", name: "Room 01", capacity: 6 },
    { id: "02", name: "Room 02", capacity: 4 },
    { id: "03", name: "Room 03", capacity: 4 },
    { id: "04", name: "Room 04", capacity: 6 },
    { id: "05", name: "Room 05", capacity: 4 },
    { id: "06", name: "Room 06", capacity: 4 }
  ],

  plans: [
    { id: "daily-bed", label: "تخت روزانه", period: "per person / night" },
    { id: "monthly-bed", label: "تخت ماهانه", period: "per person / month" },
    { id: "daily-private", label: "اتاق خصوصی روزانه", period: "per room / night" },
    { id: "monthly-private", label: "اتاق خصوصی ماهانه", period: "per room / month" }
  ]
};
