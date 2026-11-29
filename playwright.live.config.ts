import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'tests/live',workers:1,retries:0,use:{baseURL:'http://127.0.0.1:4440',headless:true},webServer:{command:'node scripts/live/server.mjs',url:'http://127.0.0.1:4440/demo/',reuseExistingServer:false},reporter:'list'});
