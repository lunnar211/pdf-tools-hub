import { ClientToolPage, clientToolMetadata } from "@/components/client-tool-page";
import { SignPdfTool } from "@/components/sign-odd-even-tools";
import { TOOL_CONTENT } from "@/lib/tool-content";
const c = TOOL_CONTENT["sign-pdf"];
export const metadata = clientToolMetadata(c);
export default function Page() {
  return (
    <ClientToolPage c={c}>
      <SignPdfTool />
    </ClientToolPage>
  );
}
