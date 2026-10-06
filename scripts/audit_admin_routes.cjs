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

const adminRoutes = walk("src/app/api/admin");
console.log("Total admin route files:", adminRoutes.length);

const parsed = [];
for (const file of adminRoutes) {
  const content = fs.readFileSync(file, "utf8");
  const rel = file.replace(/\\/g, "/");
  const methods = [];
  for (const m of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
    if (new RegExp(`export\\s+async\\s+function\\s+${m}\\b`).test(content)) {
      methods.push(m);
    }
  }
  const authMatches = content.match(/requireStaff\w*\([^)]*\)|requirePermission\w*\([^)]*\)|hasPlatformPermission\([^)]*\)|requireActiveUser\([^)]*\)|getSession\([^)]*\)|requireStaffCapability40\([^)]*\)/g) || [];
  parsed.push({ file: rel, methods, auth: [...new Set(authMatches)] });
}

fs.writeFileSync("scripts/admin_routes_inventory.json", JSON.stringify(parsed, null, 2));
console.log("Written scripts/admin_routes_inventory.json with", parsed.length, "routes");
