import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { tournamentPhotosApi, type TournamentPhoto } from '../api/services';
import { getErrorMessage } from '../lib/errors';
import { Modal } from './Modal';

type PhotoSource = typeof tournamentPhotosApi & { thumbnail?: (id: string) => Promise<Blob> };

function PhotoTile({ photo, onOpen, source }: { photo: TournamentPhoto; onOpen: () => void; source: PhotoSource }) {
  const content = useQuery({
    queryKey: ['tournament-photo-thumbnail', photo.id],
    queryFn: () => (source.thumbnail ?? source.content)(photo.id),
    staleTime: 300_000,
  });
  const [url, setUrl] = useState<string>();

  useEffect(() => {
    if (!content.data) return;
    const objectUrl = URL.createObjectURL(content.data);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [content.data]);

  return (
    <button type="button" className="tournament-photo-tile" onClick={() => { if (content.isError) void content.refetch(); else onOpen(); }} disabled={!url && !content.isError} aria-label={content.isError ? `Опитай да заредиш ${photo.title}` : `Виж ${photo.title}`}>
      {url ? <img src={url} alt={photo.title} /> : <span role="status">{content.isError ? "Снимката не е налична · Опитай отново" : "Зареждане на снимката…"}</span>}
      <span className="tournament-photo-title">{photo.title}</span>
    </button>
  );
}

export function TournamentPhotos({ tournamentId, source = tournamentPhotosApi }: { tournamentId: string; source?: PhotoSource }) {
  const queryClient = useQueryClient();
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [showUpload, setShowUpload] = useState(false);
  const [activePhotoId, setActivePhotoId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [visibleCount, setVisibleCount] = useState(12);
  const photos = useQuery({
    queryKey: ['tournament-photos', tournamentId],
    queryFn: () => source.list(tournamentId),
  });
  const album = photos.data ?? [];
  const activeIndex = album.findIndex((photo) => photo.id === activePhotoId);
  const activePhoto = activeIndex >= 0 ? album[activeIndex] : null;
  const advancePhoto = (direction: -1 | 1) => {
    if (album.length < 2) return;
    setActivePhotoId((currentId) => {
      const currentIndex = album.findIndex((photo) => photo.id === currentId);
      const nextIndex = (currentIndex + direction + album.length) % album.length;
      return album[nextIndex].id;
    });
  };

  useEffect(() => {
    if (!activePhotoId || album.length < 2) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const direction = event.key === 'ArrowLeft' ? -1 : 1;
      setActivePhotoId((currentId) => {
        const currentIndex = album.findIndex((photo) => photo.id === currentId);
        return album[(currentIndex + direction + album.length) % album.length].id;
      });
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [activePhotoId, album]);
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      for (const file of files) {
        await source.upload(tournamentId, file);
        setSelectedFiles((current) => current.filter((pending) => pending !== file));
      }
      return files.length;
    },
    onSuccess: (count) => {
      setNotice(`${count} ${count === 1 ? 'снимка е добавена' : 'снимки са добавени'}.`);
      setShowUpload(false);
    },
    onSettled: () => void queryClient.invalidateQueries({queryKey: ['tournament-photos', tournamentId]}),
  });

  return (
    <section className="tournament-photos">
      <div className="section-heading">
        <h3>Снимки</h3>
        <button type="button" className="primary-button" aria-haspopup="dialog" onClick={() => { upload.reset(); setNotice(''); setShowUpload(true); }}>Добави снимки +</button>
      </div>
      {notice && <p className="success-message" role="status">{notice}</p>}
      {photos.isLoading && <div className="skeleton-grid" aria-label="Зареждане на снимките"><i/><i/><i/><i/></div>}
      {photos.isError && <div className="error-banner" role="alert">Снимките от турнира не се заредиха. {getErrorMessage(photos.error)} <button type="button" className="secondary-button small" onClick={() => void photos.refetch()}>Опитай отново</button></div>}
      {photos.isSuccess && (photos.data.length ? (
        <>
          <div className="tournament-photo-grid">
            {photos.data.slice(0, visibleCount).map((photo) => <PhotoTile key={photo.id} photo={photo} source={source} onOpen={() => setActivePhotoId(photo.id)} />)}
          </div>
          {photos.data.length > visibleCount && <button type="button" className="secondary-button" onClick={() => setVisibleCount((count) => count + 12)}>Покажи още снимки</button>}
        </>
      ) : (
        <div className="empty-card">
          <h3>Все още няма снимки от турнира</h3>
          <p>Добавените снимки от турнира ще се появят тук.</p>
          <button type="button" className="secondary-button" onClick={() => setShowUpload(true)}>Добави снимки</button>
        </div>
      ))}
      {showUpload && <Modal title="Добави снимки от турнира" busy={upload.isPending} onClose={() => {setShowUpload(false); setSelectedFiles([]);}}>
        <form className="form-grid" onSubmit={(event) => {event.preventDefault(); upload.mutate(selectedFiles);}}>
          <div className="field">
            <label className="field-label" htmlFor="tournament-photo-files">Снимки</label>
            <input id="tournament-photo-files" className="input" type="file" accept="image/*" multiple required onChange={(event) => setSelectedFiles(Array.from(event.target.files ?? []))} />
          </div>
          {upload.error && <p className="error-banner" role="alert">{getErrorMessage(upload.error)}. Останалите снимки са избрани за повторен опит.</p>}
          <button type="submit" className="primary-button" disabled={upload.isPending || !selectedFiles.length}>{upload.isPending ? "Добавяне на снимките…" : `Добави ${selectedFiles.length || ''} ${selectedFiles.length === 1 ? 'снимка' : 'снимки'}`}</button>
        </form>
      </Modal>}
      {activePhoto && <Modal title={activePhoto.title} onClose={() => setActivePhotoId(null)}>
        <div className="tournament-photo-reel">
          <div className="tournament-photo-stage">
            <PhotoPreview key={activePhoto.id} photo={activePhoto} source={source} />
            {album.length > 1 && <>
              <button type="button" className="photo-reel-arrow is-previous" aria-label="Предишна снимка" onClick={() => advancePhoto(-1)}>
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m15 5-7 7 7 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <button type="button" className="photo-reel-arrow is-next" aria-label="Следваща снимка" onClick={() => advancePhoto(1)}>
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </>}
          </div>
          <p className="photo-reel-count" role="status">{activeIndex + 1} от {album.length}{album.length > 1 && <span> · Използвайте ← → за преглед</span>}</p>
        </div>
      </Modal>}
    </section>
  );
}

function PhotoPreview({ photo, source }: { photo: TournamentPhoto; source: PhotoSource }) {
  const content = useQuery({queryKey: ['tournament-photo', photo.id], queryFn: () => source.content(photo.id), gcTime: 0});
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!content.data) return;
    const objectUrl = URL.createObjectURL(content.data);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [content.data]);
  if (content.isError) return <div className="error-banner" role="alert">Снимката не може да се отвори. <button type="button" className="secondary-button small" onClick={() => void content.refetch()}>Опитай отново</button></div>;
  return url ? <img className="tournament-photo-preview" src={url} alt={photo.title} /> : <p role="status">Зареждане на снимката…</p>;
}
