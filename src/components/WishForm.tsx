"use client";

import { useState, useTransition } from "react";
import { ActionForm, Submit } from "./ActionForm";
import { createWishAction, linkPreviewAction, updateWishAction } from "@/app/actions";
import { priceInputValue } from "@/lib/money";

type Initial = {
  id?: string;
  title?: string;
  description?: string | null;
  url?: string | null;
  imageUrl?: string | null;
  priceGrosze?: number | null;
  priority?: number;
};

export function WishForm({ personId, initial, offList }: { personId: string; initial?: Initial; offList?: boolean }) {
  const editing = Boolean(initial?.id);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl ?? "");
  const [price, setPrice] = useState(priceInputValue(initial?.priceGrosze));
  const [previewMsg, setPreviewMsg] = useState<string | null>(null);
  const [loading, startTransition] = useTransition();

  function loadPreview() {
    setPreviewMsg(null);
    startTransition(async () => {
      const res = await linkPreviewAction(url.trim());
      if ("error" in res && res.error) {
        setPreviewMsg(res.error);
        return;
      }
      if ("preview" in res && res.preview) {
        const p = res.preview;
        if (p.title && !title) setTitle(p.title);
        if (p.imageUrl) setImageUrl(p.imageUrl);
        if (p.priceGrosze != null) setPrice(priceInputValue(p.priceGrosze));
        setPreviewMsg("Uzupełniono dane ze strony — sprawdź je.");
      }
    });
  }

  return (
    <ActionForm
      action={editing ? updateWishAction : createWishAction}
      hidden={editing ? { wishId: initial!.id! } : { personId, offList: offList ? "true" : "false" }}
      className="space-y-4"
    >
      <div>
        <label className="label" htmlFor="url">Link do sklepu</label>
        <div className="flex gap-2">
          <input id="url" name="url" type="url" className="input" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button type="button" className="btn-secondary whitespace-nowrap" onClick={loadPreview} disabled={!url.trim() || loading}>
            {loading ? "Pobieram…" : "Pobierz dane"}
          </button>
        </div>
        {previewMsg && <p className="mt-1 text-sm text-stone-600">{previewMsg}</p>}
      </div>
      <div>
        <label className="label" htmlFor="title">Nazwa prezentu *</label>
        <input id="title" name="title" className="input" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="price">Orientacyjna cena (zł)</label>
          <input id="price" name="price" inputMode="decimal" className="input" placeholder="np. 149,99" value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="priority">Jak bardzo?</label>
          <select id="priority" name="priority" className="input" defaultValue={String(initial?.priority ?? 2)}>
            <option value="3">★★★ Bardzo chcę</option>
            <option value="2">★★ Chętnie</option>
            <option value="1">★ Byłoby miło</option>
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="description">Opis (rozmiar, kolor, wariant…)</label>
        <textarea id="description" name="description" rows={3} className="input" defaultValue={initial?.description ?? ""} maxLength={3000} />
      </div>
      <div>
        <label className="label" htmlFor="imageUrl">Zdjęcie (adres URL)</label>
        <div className="flex items-center gap-3">
          <input id="imageUrl" name="imageUrl" type="url" className="input" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
          {imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt="" className="h-14 w-14 shrink-0 rounded object-cover" referrerPolicy="no-referrer" />
          )}
        </div>
      </div>
      <Submit>{editing ? "Zapisz zmiany" : offList ? "Dodaj i zarezerwuj" : "Dodaj życzenie"}</Submit>
    </ActionForm>
  );
}
