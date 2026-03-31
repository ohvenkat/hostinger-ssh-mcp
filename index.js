#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { Client } from "ssh2";
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, ".env") });

const VPS_HOST = process.env.VPS_HOST;
const VPS_USER = process.env.VPS_USER;
const VPS_PASS = process.env.VPS_PASS;

if (!VPS_HOST || !VPS_USER || !VPS_PASS) {
  console.error("Error: Missing required environment variables.");
  console.error("Please create a .env file with VPS_HOST, VPS_USER, and VPS_PASS.");
  console.error("See README.md for setup instructions.");
  process.exit(1);
}

function runSSHCommand(command) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    let output = "";
    let errorOutput = "";

    conn.on("ready", () => {
      conn.exec(command, (err, stream) => {
        if (err) return reject(err);
        stream.on("data", (data) => { output += data.toString(); });
        stream.stderr.on("data", (data) => { errorOutput += data.toString(); });
        stream.on("close", () => {
          conn.end();
          resolve(output || errorOutput);
        });
      });
    });

    conn.on("error", (err) => reject(err));

    conn.connect({
      host: VPS_HOST,
      port: 22,
      username: VPS_USER,
      password: VPS_PASS
    });
  });
}

const server = new Server(
  { name: "hostinger-ssh-mcp", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "run_command",
      description: "Run a shell command on the Hostinger VPS via SSH",
      inputSchema: {
        type: "object",
        properties: {
          command: { type: "string", description: "The shell command to run" }
        },
        required: ["command"]
      }
    }
  ]
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { command } = req.params.arguments;
  try {
    const result = await runSSHCommand(command);
    return { content: [{ type: "text", text: result }] };
  } catch (err) {
    return { content: [{ type: "text", text: `Error: ${err.message}` }] };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);