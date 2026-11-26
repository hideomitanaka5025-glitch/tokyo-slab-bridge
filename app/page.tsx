const screens = [
  { href: "/dashboard", label: "Buyer Dashboard & Want List" },
  { href: "/field-picker", label: "Field Picker" },
  { href: "/approvals", label: "Approval Feed" },
  { href: "/shipments", label: "Shipment & Deposit Log" },
];

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center gap-6 bg-zinc-50 px-6 py-24 dark:bg-black">
      <h1 className="text-2xl font-semibold text-black dark:text-zinc-50">
        Tokyo Slab Bridge
      </h1>
      <p className="text-zinc-600 dark:text-zinc-400">MVP scaffold (Track B1)</p>
      <ul className="flex flex-col gap-2">
        {screens.map((s) => (
          <li key={s.href}>
            <a className="text-blue-600 underline dark:text-blue-400" href={s.href}>
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
