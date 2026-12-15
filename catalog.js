import {neon} from '@neondatabase/serverless';
export default async function handler(req,res){try{const sql=neon(process.env.DATABASE_URL);res.json(await sql`select id,name,price from demo_products where published order by id`)}catch{res.status(503).json({error:'Catalogue indisponible'})}}
