/*
 * Connexion au projet Supabase.
 * Seule la clé PUBLIQUE (« publishable » ou « anon ») doit figurer ici : elle est faite pour être visible dans le
 * navigateur. Les données restent protégées par la connexion (e-mail + mot de passe) et par les règles RLS.
 * NE JAMAIS mettre ici la clé secrète « service_role » / « secret ».
 * Laisser url vide pour utiliser l'application uniquement en mode démo.
 */
var GC = window.GC || {};
window.GC = GC;
GC.SUPABASE = {
  url: 'https://xtqcmwmongfhoibyvndb.supabase.co',
  cle: 'sb_publishable_Ci01QQP-XoiY_ZKStHRjOw_u1iSXwWT'
};
