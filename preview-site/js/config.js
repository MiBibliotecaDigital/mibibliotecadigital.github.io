window.BIBLIOTECA_CONFIG={
  supabaseUrl:"https://eiphspzvujrblldzbfwn.supabase.co",
  supabaseAnonKey:"sb_publishable_O5T6pg0Gtp93f7zz-fI8hQ_nFjaUAMl",
  // Same-origin Pages Functions proxy: avoids browser CORS restrictions on the private gateways.
  pdfGatewayUrl:new URL("/api/pdf-gateway",location.origin).toString(),
  pdfNativeGatewayUrl:new URL("/api/native-pdf-reader",location.origin).toString(),
  demoMode:false
};
