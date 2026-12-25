"""Validate and strip metadata from private receipt screenshots before local SQLite storage."""
from __future__ import annotations

import base64
import binascii
from functools import lru_cache
from io import BytesIO
import re

from .exceptions import ValidationError

MAX_PRIVATE_IMAGE_BYTES = 5 * 1024 * 1024
MAX_PRIVATE_IMAGE_PIXELS = 24_000_000


@lru_cache(maxsize=1)
def _pil_modules():
    from PIL import Image, ImageOps, UnidentifiedImageError

    heif_enabled = False
    try:
        from pillow_heif import register_heif_opener

        register_heif_opener()
        heif_enabled = True
    except ImportError:
        heif_enabled = False
    return Image, ImageOps, UnidentifiedImageError, heif_enabled


def _supported_formats(heif_enabled: bool) -> frozenset[str]:
    base = {"BMP", "GIF", "JPEG", "PNG", "TIFF", "WEBP"}
    if heif_enabled:
        base.update({"AVIF", "HEIF"})
    return frozenset(base)


def _format_label(heif_enabled: bool) -> str:
    return (
        "JPG/JPEG、PNG、WebP、GIF、BMP、TIFF、AVIF 或 HEIC/HEIF"
        if heif_enabled
        else "JPG/JPEG、PNG、WebP、GIF、BMP 或 TIFF"
    )


def clean_private_image(content_base64: str) -> bytes:
    Image, ImageOps, UnidentifiedImageError, heif_enabled = _pil_modules()
    allowed = _supported_formats(heif_enabled)
    try:
        data = base64.b64decode(content_base64, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise ValidationError("图片编码无效") from exc
    if not data:
        raise ValidationError("图片文件为空或无法读取")
    if len(data) > MAX_PRIVATE_IMAGE_BYTES:
        raise ValidationError("图片不能超过 5 MB")

    try:
        with Image.open(BytesIO(data)) as probe:
            source_format = probe.format
            source_pixels = probe.width * probe.height
            if source_format in allowed and source_pixels <= MAX_PRIVATE_IMAGE_PIXELS:
                probe.verify()
    except Image.DecompressionBombError:
        raise ValidationError("图片尺寸超过 2400 万像素") from None
    except (UnidentifiedImageError, OSError, EOFError, SyntaxError, ValueError):
        raise ValidationError("图片文件已损坏或无法解析") from None
    if source_format not in allowed:
        raise ValidationError(f"仅支持 {_format_label(heif_enabled)} 图片")
    if source_pixels > MAX_PRIVATE_IMAGE_PIXELS:
        raise ValidationError("图片尺寸超过 2400 万像素")

    image = None
    rgb = None
    try:
        image = Image.open(BytesIO(data))
        image.seek(0)
        image.load()
        ImageOps.exif_transpose(image, in_place=True)
        has_alpha = "A" in image.getbands() or (image.mode == "P" and "transparency" in image.info)
        if has_alpha:
            rgba = image.convert("RGBA")
            try:
                rgb = Image.new("RGB", image.size, "white")
                rgb.paste(rgba, mask=rgba.getchannel("A"))
            finally:
                rgba.close()
        else:
            rgb = image.convert("RGB")
        output = BytesIO()
        rgb.save(output, format="JPEG", quality=90)
        cleaned = output.getvalue()
        if len(cleaned) > MAX_PRIVATE_IMAGE_BYTES:
            raise ValidationError("图片处理后超过 5 MB，请压缩后上传")
        return cleaned
    except Image.DecompressionBombError:
        raise ValidationError("图片尺寸超过 2400 万像素") from None
    except (UnidentifiedImageError, OSError, EOFError, SyntaxError, ValueError):
        raise ValidationError("图片文件已损坏或无法解析") from None
    finally:
        if rgb is not None:
            rgb.close()
        if image is not None:
            image.close()


_VISION_DATA_URL_RE = re.compile(
    r"^data:image/(?:jpeg|jpg|png|webp|gif|heic|heif);base64,([A-Za-z0-9+/=]+)$",
    re.IGNORECASE,
)


def prepare_vision_image_data_url(
    raw_data_url: str,
    *,
    max_side: int = 1280,
    max_raw_bytes: int = 4 * 1024 * 1024,
) -> str:
    """Strictly validate, strip metadata, downscale, and re-encode a vision screenshot as JPEG data URL."""
    if not isinstance(raw_data_url, str):
        raise ValueError("截图格式无效")
    cleaned_url = raw_data_url.strip()
    match = _VISION_DATA_URL_RE.fullmatch(cleaned_url)
    if match is None:
        raise ValueError("仅支持 JPEG/PNG/WebP/GIF 图片（Base64 Data URL 格式）")
    b64_part = match.group(1)
    max_b64_len = ((max_raw_bytes + 2) // 3) * 4 + 4
    if len(b64_part) > max_b64_len:
        raise ValueError("单张截图不能超过 4 MB")
    try:
        raw_bytes = base64.b64decode(b64_part, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError("截图 Base64 编码无效") from None
    if not raw_bytes:
        raise ValueError("截图内容为空")
    if len(raw_bytes) > max_raw_bytes:
        raise ValueError("单张截图不能超过 4 MB")

    Image, ImageOps, UnidentifiedImageError, heif_enabled = _pil_modules()
    allowed = {"JPEG", "PNG", "WEBP", "GIF"}
    if heif_enabled:
        allowed.add("HEIF")

    try:
        with Image.open(BytesIO(raw_bytes)) as probe:
            source_format = probe.format
            width, height = probe.width, probe.height
            source_pixels = width * height
            if source_format in allowed and source_pixels <= MAX_PRIVATE_IMAGE_PIXELS:
                probe.verify()
    except Image.DecompressionBombError:
        raise ValueError("截图尺寸超过 2400 万像素上限") from None
    except (UnidentifiedImageError, OSError, EOFError, SyntaxError, ValueError):
        raise ValueError("截图文件已损坏或非有效图片") from None

    if source_format not in allowed:
        raise ValueError("当前环境不支持该截图格式，请上传 JPEG/PNG/WebP/GIF")
    if width <= 0 or height <= 0 or source_pixels > MAX_PRIVATE_IMAGE_PIXELS:
        raise ValueError("截图尺寸超过 2400 万像素上限")

    image = None
    rgb = None
    try:
        image = Image.open(BytesIO(raw_bytes))
        image.seek(0)
        image.load()
        ImageOps.exif_transpose(image, in_place=True)
        has_alpha = "A" in image.getbands() or (image.mode == "P" and "transparency" in image.info)
        if has_alpha:
            rgba = image.convert("RGBA")
            try:
                rgb = Image.new("RGB", image.size, "white")
                rgb.paste(rgba, mask=rgba.getchannel("A"))
            finally:
                rgba.close()
        else:
            rgb = image.convert("RGB")
        cur_w, cur_h = rgb.size
        longest = max(cur_w, cur_h)
        if max_side > 0 and longest > max_side:
            scale = max_side / float(longest)
            new_w = max(1, int(round(cur_w * scale)))
            new_h = max(1, int(round(cur_h * scale)))
            resized = rgb.resize((new_w, new_h), Image.Resampling.LANCZOS)
            rgb.close()
            rgb = resized
        output = BytesIO()
        rgb.save(output, format="JPEG", quality=82, optimize=True)
        encoded = base64.b64encode(output.getvalue()).decode("ascii")
        return f"data:image/jpeg;base64,{encoded}"
    except Image.DecompressionBombError:
        raise ValueError("截图尺寸超过 2400 万像素上限") from None
    except (UnidentifiedImageError, OSError, EOFError, SyntaxError, ValueError):
        raise ValueError("截图解析或缩放失败，请更换截图后重试") from None
    finally:
        if rgb is not None:
            rgb.close()
        if image is not None:
            image.close()
