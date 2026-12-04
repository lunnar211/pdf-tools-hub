import { ClientToolPage, clientToolMetadata } from "@/components/client-tool-page";
import { StampPdfTool } from "@/components/simple-new-tools";
import { TOOL_CONTENT } from "@/lib/tool-content";
const c = TOOL_CONTENT["stamp-pdf"];
export const metadata = clientToolMetadata(c);
export default function Page() {
  return (
    <ClientToolPage c={c}>
      <StampPdfTool />
    </ClientToolPage>
  );
}
