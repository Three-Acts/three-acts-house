import express from 'express';
import {createDeskFromEnv} from './apps/api/server.mjs';

// Vercel discovers the root Express app; the backend validates its hosted configuration.
const app=express();
app.disable('x-powered-by');
const boot=Promise.resolve().then(()=>createDeskFromEnv());
boot.catch(()=>{}); // Report a generic error through the request path; never return credentials.
app.use(async (req,res,next)=>{
  try{(await boot).app(req,res,next);}
  catch{res.status(503).json({error:'Three Acts House is not configured.'});}
});
export default app;
