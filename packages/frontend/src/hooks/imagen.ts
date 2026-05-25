import { useMutation } from "@tanstack/react-query";

type UploadResponse = {
  id: number;
  proyecto_id: number;
  extension: string;
  created_at: string;
};

export function useUploadImagen() {
  return useMutation({
    mutationFn: async ({
      proyectoId,
      file,
    }: {
      proyectoId: number;
      file: File;
    }): Promise<UploadResponse> => {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/proyectos/${proyectoId}/imagen`, {
        method: "POST",
        body: form,
      });
      if (!res.ok) {
        const error = (await res.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(error?.message ?? "Error al subir la imagen");
      }
      return res.json();
    },
  });
}

export function imagenUrl(id: number) {
  return `/api/imagen/${id}`;
}
