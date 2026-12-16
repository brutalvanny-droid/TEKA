import {createRemoteJWKSet,jwtVerify} from 'jose';
import {neon} from '@neondatabase/serverless';
const base=process.env.TEKA_AUTH_URL?.replace(/\/$/,'');
let keys;
export default async function me(req,res){
 res.setHeader('Cache-Control','private, no-store');
 const fail=(n,error)=>res.status(n).json({error});
 if(!['POST','GET'].includes(req.method))return fail(405,'Méthode invalide');
 const token=req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
 if(!token)return fail(401,'Connexion requise');
 if(!base||!process.env.TEKA_AUTH_ISSUER||!process.env.TEKA_AUTH_AUDIENCE||!process.env.TEKA_APP_DATABASE_URL)return fail(503,'Configuration serveur incomplète');
 let user;
 try{
 keys??=createRemoteJWKSet(new URL(base+'/.well-known/jwks.json'));
 const {payload}=await jwtVerify(token,keys,{issuer:process.env.TEKA_AUTH_ISSUER,audience:process.env.TEKA_AUTH_AUDIENCE,requiredClaims:['sub','exp','iat']});
 if(typeof payload.sub!=='string'||!payload.sub||payload.emailVerified!==true&&payload.email_verified!==true)return fail(403,'Adresse vérifiée requise');user=payload;
 }catch{return fail(401,'Session non validée')}
 const store=req.method==='POST'?req.body:null;
 if(req.method==='POST'&&(!store||typeof store.name!=='string'||!store.name.trim()||store.name.length>100||typeof store.slug!=='string'||!/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/.test(store.slug)))return fail(400,'Nom ou adresse invalide');
 try{
 const sql=neon(process.env.TEKA_APP_DATABASE_URL);
 const result=await sql.transaction([
 sql`SELECT set_config('teka.issuer',${user.iss},true),set_config('teka.subject',${user.sub},true)`,
 sql`INSERT INTO teka.profiles(issuer,subject,display_name) VALUES (${user.iss},${user.sub},'Vendeur') ON CONFLICT DO NOTHING`,
 ...(store?[sql`INSERT INTO teka.stores(owner_id,name,slug) SELECT id,${store.name.trim()},${store.slug} FROM teka.profiles WHERE issuer=${user.iss} AND subject=${user.sub}`]:[]),
 sql`SELECT s.name,s.slug FROM teka.stores s JOIN teka.profiles p ON p.id=s.owner_id WHERE p.issuer=${user.iss} AND p.subject=${user.sub} ORDER BY s.created_at DESC`]);return res.json(result.at(-1));
 }catch(e){return e.code==='23505'?fail(409,'Adresse indisponible'):fail(503,'Espace vendeur indisponible')}
}
