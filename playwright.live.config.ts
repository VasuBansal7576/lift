import {defineConfig} from '@playwright/test';
const port=Number(process.env.LIFT_DEMO_PORT||4440);
export default defineConfig({testDir:'tests/live',workers:1,retries:0,use:{baseURL:`http://127.0.0.1:${port}`,headless:true},webServer:{command:'node scripts/live/server.mjs',url:`http://127.0.0.1:${port}/demo/`,reuseExistingServer:false},reporter:'list'});
