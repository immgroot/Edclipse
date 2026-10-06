const fs = require("fs");
const path = require("path");

function walk(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const full = path.join(dir, file);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      results = results.concat(walk(full));
    } else if (file === "route.ts") {
      results.push(full);
    }
  }
  return results;
}

const files = walk("src/app/api/admin");

const report = [];

for (const file of files) {
  const content = fs.readFileSync(file, "utf8");
  const rel = file.replace(/\\/g, "/");
  
  // Find exported functions
  const methods = [];
  const methodRegex = /export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)\s*\(/g;
  let match;
  while ((match = methodRegex.exec(content)) !== null) {
    methods.push(match[1]);
  }
  
  // Find authorization patterns
  const permsChecked = [];
  const pRegex = /(?:requireStaffPermission|hasPlatformPermission|requireStaffCapability40|checkUserCapability40)\s*\(\s*(?:auth\.user\.id\s*,\s*|user\.id\s*,\s*|sm\.id\s*,\s*|userId\s*,\s*|escalateToStaffId\s*,\s*)?["'`]([a-zA-Z0-9_.-]+)["'`]/g;
  while ((match = pRegex.exec(content)) !== null) {
    permsChecked.push(match[1]);
  }

  // Also check if requireStaffCapability40 is present
  const has40 = content.includes("requireStaffCapability40");
  const has34 = content.includes("requireStaffPermission");
  
  report.push({
    file: rel,
    methods,
    has40,
    has34,
    permsChecked: [...new Set(permsChecked)]
  });
}

fs.writeFileSync("scripts/detailed_admin_route_audit.json", JSON.stringify(report, null, 2));
console.log("Detailed audit written. Total routes:", report.length);
