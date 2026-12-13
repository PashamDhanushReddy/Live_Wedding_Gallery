import { useState, useEffect, useRef, useCallback, lazy, Suspense } from "react";
import { UploadCloud, Upload, Camera, Lock, Eye, ScanFace, RefreshCw, AlertCircle, CheckCircle2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

import { API_BASE_URL, WS_BASE_URL, WEDDING_SLUG } from "../config";

const PhotoLightbox = lazy(() => import("../components/PhotoLightbox"));

interface Photo {
  id: number;
  url: string;
  secure_url?: string;
  thumbnail_url?: string;
  aspect?: string;
  category?: string;
}

export default function FindPhotosPage() {
  const [step, setStep] = useState<"upload" | "processing" | "results">("upload");
  const [inputMode, setInputMode] = useState<"upload" | "camera">("upload");
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [matchedPhotos, setMatchedPhotos] = useState<Photo[]>([]);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Camera state and refs
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const selectedFileRef = useRef<File | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError("Live browser camera is unavailable on this device/browser. Tap 'Open Device Camera' below.");
      return;
    }

    stopCamera();
    setCameraStarting(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err: any) {
      const msg =
        err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError"
          ? "Camera permission was denied. Allow camera access or tap 'Open Device Camera' below."
          : err?.name === "NotFoundError"
            ? "No camera detected. Use 'Open Device Camera' or upload a selfie."
            : "Could not start live camera preview. Tap 'Open Device Camera' below.";
      setCameraError(msg);
      stopCamera();
    } finally {
      setCameraStarting(false);
    }
  }, [stopCamera]);

  // Attach active stream whenever video element mounts or stream changes
  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
      }
      videoRef.current.play().catch(() => {});
    }
  }, [cameraActive, inputMode, step]);

  // Clean up camera hardware on unmount or leaving upload step
  useEffect(() => {
    if (step !== "upload" || inputMode !== "camera") {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [step, inputMode, stopCamera]);

  // Manage preview object URL lifecycle
  useEffect(() => {
    selectedFileRef.current = selectedFile;
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  useEffect(() => {
    if (step !== "results") return;

    let ws: WebSocket | null = null;
    let refreshTimer: any = null;
    try {
      ws = new WebSocket(`${WS_BASE_URL}/weddings/${WEDDING_SLUG}/`);
      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === 'new_photo') {
          // Debounce silent refresh by 2.5s so rapid photographer bursts consolidate into one single query
          clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => {
            handleUploadClick(true);
          }, 2500);
        } else if (data.type === 'delete_photo') {
          // Remove deleted photo from matches
          setMatchedPhotos(prev => prev.filter(p => p.id !== data.photo_id));
        }
      };
    } catch (_) {}

    return () => {
      clearTimeout(refreshTimer);
      ws?.close();
    };
  }, [step]);

  const openLightbox = (index: number) => {
    setCurrentPhotoIndex(index);
    setLightboxOpen(true);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
      setError(null);
      setCameraError(null);
      stopCamera();
    }
    e.target.value = "";
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Mirror horizontally to match front-facing preview
    ctx.save();
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, width, height);
    ctx.restore();

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCameraError("Failed to capture photo. Please try again.");
          return;
        }
        const capturedFile = new File([blob], `selfie-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        setSelectedFile(capturedFile);
        setError(null);
        stopCamera();
      },
      "image/jpeg",
      0.92
    );
  };

  const handleUploadClick = useCallback(async (silent = false) => {
    const fileToSend = selectedFileRef.current || selectedFile;
    if (!fileToSend) return;

    stopCamera();
    if (!silent) {
      setStep("processing");
      setError(null);
    }

    const formData = new FormData();
    formData.append("file", fileToSend);
    
    try {
      const res = await fetch(`${API_BASE_URL}/weddings/${WEDDING_SLUG}/search/`, {
        method: "POST",
        body: formData
      });
      
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.message || data.error || "Failed to search photos");
      }
      
      const mappedPhotos = (data.photos || []).map((p: any) => ({
        id: p.id,
        url: p.large_preview_url || p.preview_url || p.secure_url || p.cloudinary_url,
        thumbnail_url: p.thumbnail_url || p.preview_url || p.secure_url,
        download_url: p.download_url || p.secure_url || p.cloudinary_url,
        aspect: p.width && p.height ? `aspect-[${p.width}/${p.height}]` : "aspect-square",
      }));
      
      setMatchedPhotos(mappedPhotos);
      setSearchMessage(data.message || null);
      setStep("results");
    } catch (err: any) {
      console.error(err);
      setError(err.message);
      setStep("upload");
    }
  }, [selectedFile, stopCamera]);

  const [progress, setProgress] = useState(0);

  // Simulated progress animation when in "processing" state
  useEffect(() => {
    if (step === "processing") {
      setProgress(0);
      const interval = setInterval(() => {
        setProgress(prev => {
          if (prev < 30) return prev + Math.floor(Math.random() * 10) + 5;
          if (prev < 70) return prev + Math.floor(Math.random() * 5) + 2;
          if (prev < 98) return prev + 1;
          return 98;
        });
      }, 200);
      return () => clearInterval(interval);
    }
  }, [step]);

  return (
    <div className="flex flex-col md:flex-row min-h-[100dvh] pt-14 md:pt-16 bg-background overflow-x-clip">
      {/* Left side Image - Hidden on mobile results page to save space */}
      <div className={`w-full md:w-1/3 lg:w-2/5 h-52 sm:h-64 md:h-auto relative ${step === 'results' ? 'hidden md:block' : ''}`}>
        <img 
          src="https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&q=80&w=1200" 
          alt="Couple smiling" 
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent flex flex-col justify-end p-5 sm:p-8">
          <p className="text-white font-serif italic text-2xl sm:text-3xl md:text-4xl mb-1 sm:mb-2">Every guest</p>
          <p className="text-white font-serif text-xl sm:text-2xl md:text-3xl mb-3 sm:mb-4">has a story here</p>
          <div className="w-8 h-px bg-white/50 mb-3 sm:mb-4"></div>
          <p className="text-white/80 text-xs sm:text-sm">Find the moments where you belong</p>
        </div>
      </div>

      {/* Right side content */}
      <div className="flex-1 p-4 sm:p-6 md:p-12 flex flex-col items-center justify-center relative">
        <AnimatePresence mode="wait">
          {step === "upload" && (
            <motion.div
              key="upload"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="w-full max-w-lg"
            >
              <div className="text-center mb-10">
                <h1 className="text-4xl font-serif text-foreground mb-3">Find Your Memories</h1>
                <p className="text-muted-foreground">Upload a selfie and we'll find wedding photos containing you.</p>
              </div>

              <div className="bg-white rounded-2xl shadow-sm border border-border overflow-hidden">
                <div className="flex border-b border-border">
                  <button
                    type="button"
                    onClick={() => {
                      setInputMode("upload");
                      setCameraError(null);
                      stopCamera();
                    }}
                    className={`flex-1 py-4 flex items-center justify-center gap-2 font-medium transition-colors cursor-pointer ${
                      inputMode === "upload"
                        ? "text-primary border-b-2 border-primary bg-secondary/30"
                        : "text-muted-foreground hover:bg-secondary/50"
                    }`}
                  >
                    <UploadCloud className="w-5 h-5" />
                    Upload Selfie
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInputMode("camera");
                      setSelectedFile(null);
                      setError(null);
                      startCamera();
                    }}
                    className={`flex-1 py-4 flex items-center justify-center gap-2 font-medium transition-colors cursor-pointer ${
                      inputMode === "camera"
                        ? "text-primary border-b-2 border-primary bg-secondary/30"
                        : "text-muted-foreground hover:bg-secondary/50"
                    }`}
                  >
                    <Camera className="w-5 h-5" />
                    Take a Photo
                  </button>
                </div>

                <div className="p-5 sm:p-8">
                  {inputMode === "upload" ? (
                    <div className="border-2 border-dashed border-primary/30 rounded-3xl p-6 sm:p-10 bg-white/50 backdrop-blur-sm relative overflow-hidden group">
                      <input
                        type="file"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleFileSelect}
                      />

                      <div className="flex flex-col items-center text-center space-y-4">
                        {previewUrl ? (
                          <div className="w-28 h-28 rounded-2xl overflow-hidden border-2 border-primary/30 shadow-sm">
                            <img src={previewUrl} alt="Selected selfie preview" className="w-full h-full object-cover" />
                          </div>
                        ) : (
                          <div className="w-20 h-20 bg-primary/10 rounded-full flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
                            <Upload className="w-8 h-8 text-primary" />
                          </div>
                        )}

                        <div>
                          <h3 className="text-lg sm:text-xl font-serif text-foreground mb-2 break-all">
                            {selectedFile ? selectedFile.name : "Tap to upload a selfie"}
                          </h3>
                          <p className="text-muted-foreground text-xs sm:text-sm">
                            Supports JPG, PNG, WEBP (Max 10MB)
                          </p>
                        </div>

                        {error && (
                          <div className="text-red-500 text-sm mt-2 bg-red-50 px-4 py-2 rounded-lg">
                            {error}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => handleUploadClick(false)}
                          disabled={!selectedFile}
                          className="mt-4 bg-primary text-primary-foreground px-8 py-3 rounded-full font-medium hover:bg-primary/90 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed relative z-20 cursor-pointer"
                        >
                          Find My Photos
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4 text-center">
                      <input
                        ref={nativeCameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="user"
                        className="hidden"
                        onChange={handleFileSelect}
                      />
                      <canvas ref={canvasRef} className="hidden" />

                      {previewUrl ? (
                        <div className="space-y-4">
                          <div className="relative mx-auto w-full max-w-sm aspect-[4/3] rounded-2xl overflow-hidden border border-border bg-black shadow-sm">
                            <img src={previewUrl} alt="Captured selfie" className="w-full h-full object-cover" />
                            <div className="absolute top-3 right-3 bg-emerald-600 text-white text-xs font-medium px-2.5 py-1 rounded-full flex items-center gap-1 shadow">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Ready
                            </div>
                          </div>

                          {error && (
                            <div className="text-red-500 text-sm bg-red-50 px-4 py-2 rounded-lg">
                              {error}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-center gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedFile(null);
                                setError(null);
                                startCamera();
                              }}
                              className="px-5 py-2.5 rounded-full border border-border text-foreground hover:bg-secondary/50 text-sm font-medium flex items-center gap-2 cursor-pointer"
                            >
                              <RefreshCw className="w-4 h-4" />
                              Retake
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUploadClick(false)}
                              className="bg-primary text-primary-foreground px-8 py-2.5 rounded-full font-medium hover:bg-primary/90 transition-colors shadow-sm text-sm cursor-pointer"
                            >
                              Find My Photos
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="relative mx-auto w-full max-w-sm aspect-[4/3] rounded-2xl overflow-hidden border border-border bg-neutral-950 flex items-center justify-center">
                            <video
                              ref={videoRef}
                              playsInline
                              autoPlay
                              muted
                              className={`w-full h-full object-cover -scale-x-100 ${cameraActive ? "block" : "hidden"}`}
                            />

                            {!cameraActive && (
                              <div className="p-6 text-center text-white/80 space-y-3">
                                <Camera className="w-10 h-10 mx-auto text-primary" />
                                <p className="text-sm">
                                  {cameraStarting ? "Starting camera..." : "Camera preview is not active"}
                                </p>
                              </div>
                            )}
                          </div>

                          {cameraError && (
                            <div className="text-amber-800 bg-amber-50 border border-amber-200 text-xs sm:text-sm px-4 py-2.5 rounded-xl flex items-start gap-2 text-left">
                              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                              <span>{cameraError}</span>
                            </div>
                          )}

                          {error && (
                            <div className="text-red-500 text-sm bg-red-50 px-4 py-2 rounded-lg">
                              {error}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-center gap-3">
                            {cameraActive ? (
                              <button
                                type="button"
                                onClick={handleCapturePhoto}
                                className="bg-primary text-primary-foreground px-7 py-3 rounded-full font-medium hover:bg-primary/90 transition-colors shadow-sm flex items-center gap-2 text-sm cursor-pointer"
                              >
                                <Camera className="w-4 h-4" />
                                Capture Photo
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={startCamera}
                                disabled={cameraStarting}
                                className="bg-primary text-primary-foreground px-6 py-2.5 rounded-full font-medium hover:bg-primary/90 transition-colors shadow-sm flex items-center gap-2 text-sm cursor-pointer disabled:opacity-60"
                              >
                                <Camera className="w-4 h-4" />
                                {cameraStarting ? "Opening..." : "Start Camera"}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => nativeCameraInputRef.current?.click()}
                              className="px-5 py-2.5 rounded-full border border-border text-foreground hover:bg-secondary/50 text-sm font-medium cursor-pointer"
                            >
                              Open Device Camera
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-12 flex justify-between gap-4 text-center">
                <div className="flex-1">
                  <div className="w-12 h-12 mx-auto bg-secondary rounded-full flex items-center justify-center text-primary mb-3">
                    <ScanFace className="w-6 h-6" />
                  </div>
                  <h3 className="font-medium text-sm">AI Face Detection</h3>
                  <p className="text-xs text-muted-foreground">Accurate and secure</p>
                </div>
                <div className="flex-1">
                  <div className="w-12 h-12 mx-auto bg-secondary rounded-full flex items-center justify-center text-primary mb-3">
                    <Lock className="w-6 h-6" />
                  </div>
                  <h3 className="font-medium text-sm">Your Privacy</h3>
                  <p className="text-xs text-muted-foreground">We don't store your selfie</p>
                </div>
                <div className="flex-1">
                  <div className="w-12 h-12 mx-auto bg-secondary rounded-full flex items-center justify-center text-primary mb-3">
                    <Eye className="w-6 h-6" />
                  </div>
                  <h3 className="font-medium text-sm">Only Your Photos</h3>
                  <p className="text-xs text-muted-foreground">See your memories</p>
                </div>
              </div>
            </motion.div>
          )}

          {step === "processing" && (
            <motion.div
              key="processing"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              className="w-full max-w-lg text-center"
            >
              <div className="w-20 h-20 mx-auto text-primary mb-6 animate-pulse">
                <ScanFace className="w-full h-full" />
              </div>
              <h2 className="text-3xl font-serif text-foreground mb-3">Finding Your Memories...</h2>
              <p className="text-muted-foreground mb-12">Please wait while we analyze your selfie and search for your photos.</p>

              <div className="bg-white p-8 rounded-2xl shadow-sm border border-border text-left">
                <div className="flex items-center gap-6 mb-8">
                  <div className="relative w-24 h-24">
                    <svg className="w-full h-full rotate-[-90deg]" viewBox="0 0 36 36">
                      <path className="text-secondary stroke-current" strokeWidth="3" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                      <path className="text-primary stroke-current transition-all duration-300 ease-out" strokeWidth="3" strokeDasharray={`${progress}, 100`} fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center font-medium text-xl">{progress}%</div>
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg text-foreground">Analyzing your selfie</h3>
                    <p className="text-sm text-muted-foreground">Detecting face and creating face embedding...<br/>This may take a few seconds.</p>
                  </div>
                </div>

                <div className="space-y-6 relative before:absolute before:inset-0 before:ml-5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-border before:to-transparent">
                  {/* Timeline items can go here for more detail */}
                </div>
              </div>
            </motion.div>
          )}

          {step === "results" && (
            <motion.div
              key="results"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="max-w-4xl mx-auto"
            >
              <div className="flex justify-between items-end mb-8">
                <div>
                  <h2 className="text-3xl font-serif text-foreground mb-2">
                    {matchedPhotos.length > 0 ? "We found you!" : "No photos matched"}
                  </h2>
                  <p className="text-muted-foreground">
                    {matchedPhotos.length > 0 
                      ? `Found ${matchedPhotos.length} photos containing your face` 
                      : "We couldn't find any photos with this face yet. Please try another selfie with better lighting, or check back later!"}
                  </p>
                  {searchMessage && (
                    <p className="text-xs text-primary mt-1 font-medium bg-primary/10 px-3 py-1 rounded-full inline-block">
                      {searchMessage}
                    </p>
                  )}
                </div>
                <button 
                  onClick={() => {
                    setStep("upload");
                    setSelectedFile(null);
                    setMatchedPhotos([]);
                  }}
                  className="text-primary font-medium hover:underline flex items-center gap-2"
                >
                  <ScanFace className="w-4 h-4" />
                  Search another face
                </button>
              </div>

              {/* Gallery Grid */}
              <div className="columns-2 md:columns-3 gap-4 space-y-4">
                {matchedPhotos.map((photo, index) => (
                  <div 
                    key={photo.id} 
                    role="button"
                    tabIndex={0}
                    aria-label={`View matched photo ${photo.id}`}
                    onClick={() => openLightbox(index)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openLightbox(index);
                      }
                    }}
                    className="break-inside-avoid rounded-xl overflow-hidden shadow-sm cursor-pointer group relative bg-stone-100"
                  >
                    <img 
                      src={photo.thumbnail_url || photo.url} 
                      alt="Matched wedding selfie"
                      loading="lazy"
                      decoding="async"
                      className="w-full object-cover group-hover:scale-105 transition-transform duration-500"
                      style={{ 
                        aspectRatio: photo.aspect?.replace('aspect-[', '').replace(']', '') || 'auto'
                      }}
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center pointer-events-none">
                      <p className="text-white font-medium text-sm">View Photo</p>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {lightboxOpen && (
        <Suspense fallback={null}>
          <PhotoLightbox 
            photos={matchedPhotos} 
            initialIndex={currentPhotoIndex} 
            onClose={() => setLightboxOpen(false)} 
          />
        </Suspense>
      )}
    </div>
  );
}
