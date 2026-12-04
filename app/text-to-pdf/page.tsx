import { ClientToolPage, clientToolMetadata } from "@/components/client-tool-page";
import { TextToPdfTool } from "@/components/text-metadata-tools";
import { TOOL_CONTENT } from "@/lib/tool-content";
const c = TOOL_CONTENT["text-to-pdf"];
export const metadata = clientToolMetadata(c);
export default function Page() {
  return (
    <ClientToolPage c={c}>
      <TextToPdfTool />
    </ClientToolPage>
  );
}
