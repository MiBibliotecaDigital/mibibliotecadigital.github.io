const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function response(message,status,headers){
  headers.set("Content-Type","text/plain; charset=utf-8");
  headers.set("Cache-Control","private, no-store, no-cache, max-age=0, must-revalidate");
  headers.set("X-Robots-Tag","noindex, nofollow, noarchive, nosnippet");
  headers.set("X-Content-Type-Options","nosniff");
  headers.set("Referrer-Policy","no-referrer");
  return new Response(message,{status,headers});
}

function makeHeaders(request,env){
  const origin=request.headers.get("Origin");
  const headers=new Headers({
    "Vary":"Origin",
    "Access-Control-Allow-Methods":"GET, HEAD, POST, OPTIONS",
    "Access-Control-Allow-Headers":"Authorization, Range, Content-Type, If-Range, If-None-Match",
    "Access-Control-Expose-Headers":"Accept-Ranges, Content-Length, Content-Range, Content-Type, ETag, Last-Modified"
  });
  if(origin&&origin===env.APP_ORIGIN)headers.set("Access-Control-Allow-Origin",env.APP_ORIGIN);
  return {headers,origin};
}

function fromBase64Url(value){
  const normalized=value.replace(/-/g,"+").replace(/_/g,"/");
  const padded=normalized+"=".repeat((4-normalized.length%4)%4);
  return Uint8Array.from(atob(padded),char=>char.charCodeAt(0));
}

function toBase64Url(bytes){
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
}

function secretBytes(value){
  if(!/^[0-9a-f]{64}$/i.test(value||""))throw new Error("Invalid ticket encryption key");
  return Uint8Array.from(value.match(/.{2}/g),pair=>parseInt(pair,16));
}

async function encryptionKey(env,usage){
  return crypto.subtle.importKey("raw",secretBytes(env.PDF_TICKET_SECRET),{name:"AES-GCM"},false,[usage]);
}

function jwtExpiration(token){
  try{
    const part=String(token||"").split(".")[1];
    if(!part)return 0;
    const payload=JSON.parse(new TextDecoder().decode(fromBase64Url(part)));
    return Number(payload.exp)||0;
  }catch{return 0}
}

async function issueTicket(request,env,headers,documentId){
  if(request.method!=="POST"){
    headers.set("Allow","POST, OPTIONS");
    return response("Method not allowed",405,headers);
  }
  if(!UUID_RE.test(documentId))return response("Not found",404,headers);
  const authorization=request.headers.get("Authorization")||"";
  const match=/^Bearer\s+(\S+)$/i.exec(authorization);
  if(!match)return response("Authentication required",401,headers);
  if(!env.PDF_GATEWAY_URL||!env.PDF_TICKET_SECRET)return response("Native PDF gateway is not configured",503,headers);
  try{
    const upstreamUrl=env.PDF_GATEWAY_URL.replace(/\/+$/,"")+"/pdf/"+encodeURIComponent(documentId);
    const check=await fetch(upstreamUrl,{method:"GET",headers:{Authorization:"Bearer "+match[1],Range:"bytes=0-0",Accept:"application/pdf"}});
    if(!check.ok){
      try{await check.body?.cancel()}catch{}
      return response(check.status===404?"Document not found":check.status===401||check.status===403?"Authentication or permission check failed":"Could not verify document access",check.status===404?404:check.status===401||check.status===403?check.status:502,headers);
    }
    try{await check.body?.cancel()}catch{}
    const now=Math.floor(Date.now()/1000);
    const expiresAt=Math.min(now+3600,jwtExpiration(match[1]));
    if(expiresAt<=now+10)return response("The current session is about to expire. Sign in again.",401,headers);
    const payload={v:1,id:documentId,accessToken:match[1],exp:expiresAt};
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await encryptionKey(env,"encrypt");
    const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(payload)));
    const combined=new Uint8Array(iv.length+encrypted.byteLength);
    combined.set(iv,0);
    combined.set(new Uint8Array(encrypted),iv.length);
    const ticket=toBase64Url(combined);
    const readerUrl=new URL("/pdf/"+documentId,request.url);
    readerUrl.searchParams.set("ticket",ticket);
    headers.set("Content-Type","application/json; charset=utf-8");
    headers.set("Cache-Control","private, no-store");
    return new Response(JSON.stringify({url:readerUrl.toString(),expiresAt}),{status:200,headers});
  }catch(error){
    console.error("Native PDF ticket issuance failed",error);
    return response("Unable to authorize native PDF viewing",502,headers);
  }
}

async function serveNativePdf(request,env,headers,documentId){
  if(request.method!=="GET"&&request.method!=="HEAD"){
    headers.set("Allow","GET, HEAD, OPTIONS");
    return response("Method not allowed",405,headers);
  }
  if(!UUID_RE.test(documentId))return response("Not found",404,headers);
  if(!env.PDF_GATEWAY_URL||!env.PDF_TICKET_SECRET)return response("Native PDF gateway is not configured",503,headers);
  try{
    const ticket=new URL(request.url).searchParams.get("ticket")||"";
    if(ticket.length<40||ticket.length>8192)return response("A valid viewing ticket is required",401,headers);
    const combined=fromBase64Url(ticket);
    if(combined.length<=12)return response("Invalid viewing ticket",401,headers);
    const iv=combined.slice(0,12);
    const ciphertext=combined.slice(12);
    const key=await encryptionKey(env,"decrypt");
    const plaintext=await crypto.subtle.decrypt({name:"AES-GCM",iv},key,ciphertext);
    const payload=JSON.parse(new TextDecoder().decode(plaintext));
    const now=Math.floor(Date.now()/1000);
    if(payload?.v!==1||payload.id!==documentId||typeof payload.accessToken!=="string"||!/^\S+\.\S+\.\S+$/.test(payload.accessToken)||!Number.isSafeInteger(payload.exp)||payload.exp<=now||payload.exp>now+3660){
      return response("Viewing ticket expired or invalid",401,headers);
    }
    const upstreamUrl=env.PDF_GATEWAY_URL.replace(/\/+$/,"")+"/pdf/"+encodeURIComponent(documentId);
    const upstreamHeaders=new Headers({Authorization:"Bearer "+payload.accessToken,Accept:"application/pdf"});
    for(const name of ["Range","If-Range","If-None-Match"]) {
      const value=request.headers.get(name);
      if(value)upstreamHeaders.set(name,value);
    }
    const upstream=await fetch(upstreamUrl,{method:request.method,headers:upstreamHeaders});
    if(upstream.status===302)return response("The reading session expired. Return to the library and open the document again.",401,headers);
    const responseHeaders=new Headers(upstream.headers);
    responseHeaders.set("Cache-Control","private, no-store, no-cache, max-age=0, must-revalidate");
    responseHeaders.set("Referrer-Policy","no-referrer");
    responseHeaders.set("X-Robots-Tag","noindex, nofollow, noarchive, nosnippet");
    responseHeaders.set("X-Content-Type-Options","nosniff");
    if(headers.has("Access-Control-Allow-Origin"))responseHeaders.set("Access-Control-Allow-Origin",headers.get("Access-Control-Allow-Origin"));
    responseHeaders.set("Vary","Origin");
    return new Response(upstream.body,{status:upstream.status,statusText:upstream.statusText,headers:responseHeaders});
  }catch(error){
    if(error?.name==="OperationError"||error?.name==="DataError")return response("Invalid viewing ticket",401,headers);
    console.error("Native PDF proxy failed",error);
    return response("Unable to retrieve document",502,headers);
  }
}

export default {
  async fetch(request,env){
    const {headers,origin}=makeHeaders(request,env);
    if(origin&&origin!==env.APP_ORIGIN)return response("Origin not allowed",403,headers);
    if(request.method==="OPTIONS"){
      if(origin!==env.APP_ORIGIN)return response("Origin not allowed",403,headers);
      return new Response(null,{status:204,headers});
    }
    const pathname=new URL(request.url).pathname;
    const ticketMatch=pathname.match(/^\/ticket\/([^/]+)$/);
    if(ticketMatch)return issueTicket(request,env,headers,ticketMatch[1]);
    const pdfMatch=pathname.match(/^\/pdf\/([^/]+)$/);
    if(pdfMatch)return serveNativePdf(request,env,headers,pdfMatch[1]);
    headers.set("Allow","GET, HEAD, POST, OPTIONS");
    return response("Not found",404,headers);
  }
};
