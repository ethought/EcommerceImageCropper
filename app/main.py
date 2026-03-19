from __future__ import annotations

import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

from PIL import Image, ImageTk

from app.cropper import CropRect, batch_crop_images


class CropperApp:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.root.title("Ecommerce JPG Cropper")
        self.root.geometry("980x700")

        self.selected_files: list[Path] = []
        self.output_dir: Path | None = None
        self.preview_image_path: Path | None = None
        self.preview_photo: ImageTk.PhotoImage | None = None
        self.preview_scale_x = 1.0
        self.preview_scale_y = 1.0

        self.drag_start: tuple[int, int] | None = None
        self.selection_id: int | None = None

        self.left_var = tk.IntVar(value=0)
        self.top_var = tk.IntVar(value=0)
        self.right_var = tk.IntVar(value=0)
        self.bottom_var = tk.IntVar(value=0)
        self.quality_var = tk.IntVar(value=92)

        self._build_ui()

    def _build_ui(self) -> None:
        controls = ttk.Frame(self.root, padding=10)
        controls.pack(side=tk.TOP, fill=tk.X)

        ttk.Button(controls, text="Select JPGs", command=self.select_images).grid(row=0, column=0, padx=4, pady=4)
        ttk.Button(controls, text="Choose Output Folder", command=self.select_output).grid(row=0, column=1, padx=4, pady=4)
        ttk.Button(controls, text="Bulk Crop + Save", command=self.bulk_save).grid(row=0, column=2, padx=4, pady=4)

        ttk.Label(controls, text="Left").grid(row=1, column=0, sticky=tk.E)
        ttk.Entry(controls, textvariable=self.left_var, width=8).grid(row=1, column=1, sticky=tk.W)
        ttk.Label(controls, text="Top").grid(row=1, column=2, sticky=tk.E)
        ttk.Entry(controls, textvariable=self.top_var, width=8).grid(row=1, column=3, sticky=tk.W)
        ttk.Label(controls, text="Right").grid(row=1, column=4, sticky=tk.E)
        ttk.Entry(controls, textvariable=self.right_var, width=8).grid(row=1, column=5, sticky=tk.W)
        ttk.Label(controls, text="Bottom").grid(row=1, column=6, sticky=tk.E)
        ttk.Entry(controls, textvariable=self.bottom_var, width=8).grid(row=1, column=7, sticky=tk.W)
        ttk.Label(controls, text="Quality").grid(row=1, column=8, sticky=tk.E)
        ttk.Spinbox(controls, from_=70, to=100, textvariable=self.quality_var, width=6).grid(row=1, column=9, sticky=tk.W)

        self.status_var = tk.StringVar(value="Select JPG images to start.")
        ttk.Label(self.root, textvariable=self.status_var, padding=(10, 0, 10, 8)).pack(side=tk.TOP, fill=tk.X)

        body = ttk.Frame(self.root, padding=(10, 0, 10, 10))
        body.pack(fill=tk.BOTH, expand=True)

        left_panel = ttk.Frame(body)
        left_panel.pack(side=tk.LEFT, fill=tk.Y)

        ttk.Label(left_panel, text="Selected Files").pack(anchor=tk.W, pady=(0, 4))
        self.file_list = tk.Listbox(left_panel, width=45, height=28)
        self.file_list.pack(fill=tk.Y)

        right_panel = ttk.Frame(body)
        right_panel.pack(side=tk.LEFT, fill=tk.BOTH, expand=True, padx=(12, 0))

        self.canvas = tk.Canvas(right_panel, bg="#111111")
        self.canvas.pack(fill=tk.BOTH, expand=True)
        self.canvas.bind("<ButtonPress-1>", self.on_drag_start)
        self.canvas.bind("<B1-Motion>", self.on_drag_move)
        self.canvas.bind("<ButtonRelease-1>", self.on_drag_end)

    def select_images(self) -> None:
        selected = filedialog.askopenfilenames(
            title="Choose JPG images",
            filetypes=[("JPG images", "*.jpg *.jpeg *.JPG *.JPEG")],
        )
        if not selected:
            return

        self.selected_files = [Path(item) for item in selected]
        self.file_list.delete(0, tk.END)
        for file in self.selected_files:
            self.file_list.insert(tk.END, file.name)

        self.preview_image_path = self.selected_files[0]
        self._render_preview()
        self.status_var.set(f"Loaded {len(self.selected_files)} JPG files.")

    def select_output(self) -> None:
        selected = filedialog.askdirectory(title="Choose output directory")
        if not selected:
            return
        self.output_dir = Path(selected)
        self.status_var.set(f"Output folder set to: {self.output_dir}")

    def _render_preview(self) -> None:
        if not self.preview_image_path:
            return

        with Image.open(self.preview_image_path) as image:
            original_w, original_h = image.size
            max_w, max_h = 700, 560
            ratio = min(max_w / original_w, max_h / original_h, 1.0)
            resized_w = int(original_w * ratio)
            resized_h = int(original_h * ratio)
            resized = image.resize((resized_w, resized_h), Image.Resampling.LANCZOS)

        self.preview_scale_x = original_w / resized_w
        self.preview_scale_y = original_h / resized_h

        self.preview_photo = ImageTk.PhotoImage(resized)
        self.canvas.delete("all")
        self.canvas.create_image(0, 0, anchor=tk.NW, image=self.preview_photo)
        self.canvas.config(scrollregion=self.canvas.bbox("all"))

    def on_drag_start(self, event: tk.Event) -> None:
        if self.preview_photo is None:
            return
        self.drag_start = (event.x, event.y)
        if self.selection_id is not None:
            self.canvas.delete(self.selection_id)
        self.selection_id = self.canvas.create_rectangle(event.x, event.y, event.x, event.y, outline="#00ff84", width=2)

    def on_drag_move(self, event: tk.Event) -> None:
        if self.drag_start is None or self.selection_id is None:
            return
        x0, y0 = self.drag_start
        self.canvas.coords(self.selection_id, x0, y0, event.x, event.y)

    def on_drag_end(self, event: tk.Event) -> None:
        if self.drag_start is None:
            return
        x0, y0 = self.drag_start
        x1, y1 = event.x, event.y
        self.drag_start = None

        left = int(min(x0, x1) * self.preview_scale_x)
        top = int(min(y0, y1) * self.preview_scale_y)
        right = int(max(x0, x1) * self.preview_scale_x)
        bottom = int(max(y0, y1) * self.preview_scale_y)

        self.left_var.set(left)
        self.top_var.set(top)
        self.right_var.set(right)
        self.bottom_var.set(bottom)
        self.status_var.set("Crop area updated from preview selection.")

    def bulk_save(self) -> None:
        if not self.selected_files:
            messagebox.showerror("No input", "Select at least one JPG image.")
            return
        if self.output_dir is None:
            messagebox.showerror("No output folder", "Choose an output folder first.")
            return

        rect = CropRect(
            left=self.left_var.get(),
            top=self.top_var.get(),
            right=self.right_var.get(),
            bottom=self.bottom_var.get(),
        )
        if not rect.is_valid():
            messagebox.showerror("Invalid crop", "Crop rectangle must have positive width and height.")
            return

        try:
            output_paths = batch_crop_images(
                sources=self.selected_files,
                output_dir=self.output_dir,
                rect=rect,
                quality=self.quality_var.get(),
            )
        except Exception as exc:  # noqa: BLE001 - UI app should surface failures.
            messagebox.showerror("Crop failed", str(exc))
            self.status_var.set("Bulk crop failed. Review the error and try again.")
            return

        self.status_var.set(f"Saved {len(output_paths)} cropped JPG files to {self.output_dir}.")
        messagebox.showinfo("Done", f"Saved {len(output_paths)} files.")


def main() -> None:
    root = tk.Tk()
    app = CropperApp(root)
    app._render_preview()
    root.mainloop()


if __name__ == "__main__":
    main()
