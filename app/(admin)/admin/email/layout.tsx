import { EmailSubNav } from "@/components/admin/AdminNav";

export default function EmailLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <EmailSubNav />
      {children}
    </>
  );
}
