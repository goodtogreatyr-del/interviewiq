import CopilotLauncher from "@/components/copilot-launcher";

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      {children}
      <CopilotLauncher />
    </>
  );
}
