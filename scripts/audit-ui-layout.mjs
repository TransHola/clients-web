import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, "..")

const errors = []

// 1. Verify Tailwind v4 + Base UI (@base-ui/react) custom variants are active in globals.css
const globalsCssPath = path.join(rootDir, "src/app/globals.css")
const globalsCss = fs.readFileSync(globalsCssPath, "utf8")
if (
  !globalsCss.includes('shadcn/tailwind.css') &&
  !globalsCss.includes("@custom-variant data-horizontal")
) {
  errors.push(
    "src/app/globals.css is missing @import \"shadcn/tailwind.css\" (required for @base-ui/react data-horizontal / data-active / data-open variants)."
  )
}

// 2. Verify Tabs root component explicitly enforces vertical flex-col stacking when orientation !== 'vertical'
const tabsPath = path.join(rootDir, "src/components/ui/tabs.tsx")
const tabsSrc = fs.readFileSync(tabsPath, "utf8")
if (!tabsSrc.includes("flex-col") || !tabsSrc.includes("w-full")) {
  errors.push(
    "src/components/ui/tabs.tsx must explicitly enforce 'w-full' and 'flex-col' for horizontal Tabs so TabsList and TabsContent never split side-by-side."
  )
}

// 3. Verify Billing page uses semantic table layout on desktop (no cramped col-span-1 financial cells)
const billingPath = path.join(rootDir, "src/app/(main)/billing/page.tsx")
if (fs.existsSync(billingPath)) {
  const billingSrc = fs.readFileSync(billingPath, "utf8")
  if (billingSrc.includes("lg:col-span-1 text-right")) {
    errors.push(
      "src/app/(main)/billing/page.tsx must not use cramped 1/12 grid columns (lg:col-span-1) for currency figures."
    )
  }
}

// 4. Verify Base UI GroupLabel primitives are never exposed unwrapped (prevents MenuGroupRootContext runtime crashes)
for (const rel of ["src/components/ui/dropdown-menu.tsx", "src/components/ui/select.tsx"]) {
  const full = path.join(rootDir, rel)
  if (fs.existsSync(full)) {
    const content = fs.readFileSync(full, "utf8")
    if (content.includes("Primitive.GroupLabel")) {
      errors.push(
        `${rel} uses *Primitive.GroupLabel directly, which crashes at runtime when rendered outside Group. Use a safe presentation element instead.`
      )
    }
  }
}

if (errors.length > 0) {
  console.error("\n✖ UI Layout Integrity Audit Failed:")
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}

console.log("✓ audit-ui-layout: Tailwind v4 Base UI variants & Tabs/Table layout invariants verified.")
