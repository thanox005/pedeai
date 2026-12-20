/* Configuração do Pedeaí.
 * Deixe supabaseUrl e supabaseKey vazios para rodar em MODO DEMONSTRAÇÃO (dados só no navegador).
 * A chave "anon" é pública por desenho: a segurança vem das regras RLS e da função create_order
 * (supabase/001_init.sql, testadas com 30 verificações).
 * NUNCA coloque a chave "service_role" aqui. */
window.PEDEAI_CONFIG = {
  supabaseUrl: "https://iqkwwfrkpyfsujedlvxy.supabase.co",
  supabaseKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imlxa3d3ZnJrcHlmc3VqZWRsdnh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3MTkwOTUsImV4cCI6MjExMzI5NTA5NX0.APauJwSv_j3ELpwdYM7Tw9k6MSJSZSsCV4-mh_agPO8",
  /* Endereço público do site, usado no link da loja e no QR code. Vazio = origem atual. */
  siteUrl: "https://thanox005.github.io/pedeai",
  /* WhatsApp comercial do Pedeaí (com DDD, só números). */
  salesWhatsapp: "5577981396292"
};
