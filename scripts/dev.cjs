const { spawn } = require("node:child_process");

const processes = [
  {
    name: "backend",
    command: "npm",
    args: ["run", "dev", "--prefix", "backend"]
  },
  {
    name: "frontend",
    command: "npm",
    args: ["run", "dev:frontend"]
  }
];

function start({ name, command, args }) {
  const child = spawn(command, args, {
    cwd: process.cwd(),
    env: process.env,
    stdio: ["inherit", "pipe", "pipe"]
  });

  const prefix = `[${name}]`;

  child.stdout.on("data", (chunk) => {
    process.stdout.write(
      String(chunk)
        .split("\n")
        .filter(Boolean)
        .map((line) => `${prefix} ${line}`)
        .join("\n") + "\n"
    );
  });

  child.stderr.on("data", (chunk) => {
    process.stderr.write(
      String(chunk)
        .split("\n")
        .filter(Boolean)
        .map((line) => `${prefix} ${line}`)
        .join("\n") + "\n"
    );
  });

  child.on("exit", (code) => {
    if (code && !shuttingDown) {
      console.error(`${prefix} exited with code ${code}`);
      shutdown(code);
    }
  });

  return child;
}

let shuttingDown = false;
const children = processes.map(start);

function shutdown(code = 0) {
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
  }
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
