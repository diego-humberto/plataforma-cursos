type Props = {};

import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import useApiUrl from "@/hooks/useApiUrl";
import { toast } from "sonner";
import { useEffect, useState } from "react";
import { PDF_OPEN_APP_KEY, getPdfOpenApp } from "@/utils/pdf-open-app";

const formSchema = z.object({
  url: z
    .string()
    .url("API inválida")
    .min(1, "Informe uma API")
    .max(512, "API longa demais"),
});

export default function SettingsPage({}: Props) {
  const { apiUrl, resetApiUrl, setApiUrl } = useApiUrl();
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      url: apiUrl,
    },
  });

  function onSubmit(values: z.infer<typeof formSchema>) {
    setApiUrl(values.url);
    toast.success("API atualizada com sucesso!");
  }

  useEffect(() => {
    form.setValue("url", apiUrl);
  }, [apiUrl]);

  // Programa para abrir PDFs externamente
  const [pdfApp, setPdfApp] = useState(getPdfOpenApp);

  const savePdfApp = async () => {
    const value = pdfApp.trim().replace(/^"|"$/g, "");
    if (!value) {
      localStorage.removeItem(PDF_OPEN_APP_KEY);
      setPdfApp("");
      toast.success("PDFs voltarão a abrir no programa padrão do Windows.");
      return;
    }
    try {
      const res = await fetch(`${apiUrl}/api/validate-app`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: value }),
      });
      const data = await res.json();
      if (!data.exists) {
        toast.error("Programa não encontrado nesse caminho. Verifique o .exe.");
        return;
      }
      localStorage.setItem(PDF_OPEN_APP_KEY, value);
      setPdfApp(value);
      toast.success("Programa padrão para PDFs salvo!");
    } catch {
      toast.error("Erro ao validar o caminho do programa.");
    }
  };

  return (
    <div className="">
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-6 max-w-md mx-auto flex flex-col "
        >
          <FormField
            control={form.control}
            name="url"
            render={({ field }) => (
              <FormItem className="flex flex-col items-start">
                <FormLabel>API</FormLabel>
                <FormControl>
                  <Input
                    placeholder="ex: http://localhost:5000"
                    type="url"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
                <FormDescription>
                  Não coloque '/' no final da url
                </FormDescription>
              </FormItem>
            )}
          />
          <div className="space-x-4 flex justify-end">
            <Button
              type="button"
              onClick={resetApiUrl}
              variant="outline"
              className=""
            >
              Restaurar
            </Button>
            <Button type="submit">Salvar</Button>
          </div>
        </form>
      </Form>

      {/* Programa para abrir PDFs externamente */}
      <div className="max-w-md mx-auto mt-10 space-y-3 rounded-lg border p-4">
        <div>
          <h3 className="text-sm font-semibold">Programa para abrir PDFs</h3>
          <p className="text-xs text-muted-foreground mt-1">
            Caminho do executável usado ao abrir PDFs externamente. Vazio = programa
            padrão do Windows. O botão direito no ícone de abrir sempre deixa escolher na hora.
          </p>
        </div>
        <Input
          placeholder="Ex: C:\Program Files\SumatraPDF\SumatraPDF.exe"
          value={pdfApp}
          onChange={(e) => setPdfApp(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") savePdfApp();
          }}
        />
        <div className="flex justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setPdfApp("");
              localStorage.removeItem(PDF_OPEN_APP_KEY);
              toast.success("PDFs voltarão a abrir no programa padrão do Windows.");
            }}
          >
            Limpar
          </Button>
          <Button type="button" onClick={savePdfApp}>
            Salvar
          </Button>
        </div>
      </div>
    </div>
  );
}
