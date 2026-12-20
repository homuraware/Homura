<#
.SYNOPSIS
    Embeds a multi-resolution .ico file directly into a Windows PE executable's
    RT_GROUP_ICON and RT_ICON resources using Win32 BeginUpdateResourceW/UpdateResourceW.
.DESCRIPTION
    Enumerates existing RT_GROUP_ICON and RT_ICON resources in the target PE
    binary, removes stale Firefox/upstream icons while preserving VersionInfo and
    Manifest resources, converts PNG frames smaller than 256x256 into standard
    32-bit BGRA DIBs with 1-bit AND masks for universal Windows Shell/Taskbar
    compatibility, and writes the new icon frames to all group icon IDs.
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$ExePath,

    [Parameter(Mandatory = $true)]
    [string]$IcoPath,

    [int[]]$GroupIds = @(),

    [uint16]$LanguageId = 1033
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $ExePath)) {
    throw "Target executable not found: $ExePath"
}
if (-not (Test-Path -LiteralPath $IcoPath)) {
    throw "Icon file not found: $IcoPath"
}

$ExeFull = (Resolve-Path -LiteralPath $ExePath).Path
$IcoFull = (Resolve-Path -LiteralPath $IcoPath).Path

$CSharpSource = @"
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

namespace HomuraPeTools {
    public static class PeIconEmbedder {
        private const uint LOAD_LIBRARY_AS_DATAFILE = 0x00000002;
        private const uint LOAD_LIBRARY_AS_IMAGE_RESOURCE = 0x00000020;
        private static readonly IntPtr RT_ICON = new IntPtr(3);
        private static readonly IntPtr RT_GROUP_ICON = new IntPtr(14);

        private delegate bool EnumResNameProc(IntPtr hModule, IntPtr lpszType, IntPtr lpszName, IntPtr lParam);
        private delegate bool EnumResLangProc(IntPtr hModule, IntPtr lpszType, IntPtr lpszName, ushort wIDLanguage, IntPtr lParam);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr LoadLibraryExW(string lpLibFileName, IntPtr hFile, uint dwFlags);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool FreeLibrary(IntPtr hLibModule);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool EnumResourceNamesW(IntPtr hModule, IntPtr lpType, EnumResNameProc lpEnumFunc, IntPtr lParam);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool EnumResourceLanguagesW(IntPtr hModule, IntPtr lpType, IntPtr lpName, EnumResLangProc lpEnumFunc, IntPtr lParam);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr BeginUpdateResourceW(string pFileName, [MarshalAs(UnmanagedType.Bool)] bool bDeleteExistingResources);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool UpdateResourceW(IntPtr hUpdate, IntPtr lpType, IntPtr lpName, ushort wLanguage, byte[] lpData, uint cb);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool UpdateResourceW(IntPtr hUpdate, IntPtr lpType, string lpName, ushort wLanguage, byte[] lpData, uint cb);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool EndUpdateResourceW(IntPtr hUpdate, [MarshalAs(UnmanagedType.Bool)] bool fDiscard);

        private sealed class ExistingResource {
            public bool IsIntId;
            public int IntId;
            public string StrName;
            public ushort Lang;
        }

        private sealed class IconFrame {
            public byte WidthByte;
            public byte HeightByte;
            public ushort Planes;
            public ushort BitCount;
            public byte[] Payload;
        }

        private static bool IsIntResource(IntPtr ptr) {
            long val = ptr.ToInt64();
            return val >= 0 && val <= 0xFFFF;
        }

        private static List<ExistingResource> EnumResources(IntPtr hMod, IntPtr resType) {
            var list = new List<ExistingResource>();
            EnumResNameProc nameProc = (mod, type, name, lParam) => {
                bool isInt = IsIntResource(name);
                int intId = isInt ? (int)name.ToInt64() : 0;
                string strName = isInt ? null : Marshal.PtrToStringUni(name);
                EnumResLangProc langProc = (m2, t2, n2, lang, lp2) => {
                    list.Add(new ExistingResource {
                        IsIntId = isInt,
                        IntId = intId,
                        StrName = strName,
                        Lang = lang
                    });
                    return true;
                };
                EnumResourceLanguagesW(mod, type, name, langProc, IntPtr.Zero);
                return true;
            };
            EnumResourceNamesW(hMod, resType, nameProc, IntPtr.Zero);
            return list;
        }

        private static bool IsPng(byte[] data) {
            return data.Length >= 8 &&
                data[0] == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47 &&
                data[4] == 0x0D && data[5] == 0x0A && data[6] == 0x1A && data[7] == 0x0A;
        }

        private static byte[] ConvertPngToIconDib(byte[] pngBytes, int expectedWidth, int expectedHeight) {
            using (var ms = new MemoryStream(pngBytes))
            using (var rawBmp = new Bitmap(ms))
            using (var bmp = new Bitmap(rawBmp.Width, rawBmp.Height, PixelFormat.Format32bppArgb)) {
                using (var g = Graphics.FromImage(bmp)) {
                    g.DrawImage(rawBmp, 0, 0, rawBmp.Width, rawBmp.Height);
                }
                int w = bmp.Width;
                int h = bmp.Height;
                var rect = new Rectangle(0, 0, w, h);
                var data = bmp.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
                byte[] pixels = new byte[w * h * 4];
                try {
                    for (int y = 0; y < h; y++) {
                        IntPtr srcRow = IntPtr.Add(data.Scan0, y * data.Stride);
                        Marshal.Copy(srcRow, pixels, y * w * 4, w * 4);
                    }
                } finally {
                    bmp.UnlockBits(data);
                }

                int xorBytes = w * h * 4;
                int maskStride = ((w + 31) / 32) * 4;
                int andBytes = maskStride * h;
                byte[] dib = new byte[40 + xorBytes + andBytes];

                using (var outMs = new MemoryStream(dib))
                using (var bw = new BinaryWriter(outMs)) {
                    // BITMAPINFOHEADER
                    bw.Write((uint)40);
                    bw.Write((int)w);
                    bw.Write((int)(h * 2));
                    bw.Write((ushort)1);
                    bw.Write((ushort)32);
                    bw.Write((uint)0);
                    bw.Write((uint)xorBytes);
                    bw.Write((int)0);
                    bw.Write((int)0);
                    bw.Write((uint)0);
                    bw.Write((uint)0);

                    // Bottom-up 32bpp BGRA pixel data
                    for (int y = h - 1; y >= 0; y--) {
                        bw.Write(pixels, y * w * 4, w * 4);
                    }

                    // Bottom-up 1bpp AND mask (DWORD-aligned rows)
                    for (int y = h - 1; y >= 0; y--) {
                        byte[] maskRow = new byte[maskStride];
                        for (int x = 0; x < w; x++) {
                            byte alpha = pixels[(y * w + x) * 4 + 3];
                            if (alpha < 128) {
                                maskRow[x >> 3] |= (byte)(0x80 >> (x & 7));
                            }
                        }
                        bw.Write(maskRow);
                    }
                }
                return dib;
            }
        }

        private static List<IconFrame> LoadIcoFrames(string icoPath) {
            byte[] ico = File.ReadAllBytes(icoPath);
            if (ico.Length < 6) throw new InvalidDataException("Invalid ICO header.");
            ushort reserved = BitConverter.ToUInt16(ico, 0);
            ushort type = BitConverter.ToUInt16(ico, 2);
            ushort count = BitConverter.ToUInt16(ico, 4);
            if (reserved != 0 || type != 1 || count == 0) {
                throw new InvalidDataException("ICO file has invalid header.");
            }
            if (ico.Length < 6 + count * 16) {
                throw new InvalidDataException("Truncated ICO directory.");
            }

            var frames = new List<IconFrame>();
            for (int i = 0; i < count; i++) {
                int off = 6 + i * 16;
                byte wByte = ico[off];
                byte hByte = ico[off + 1];
                int w = wByte == 0 ? 256 : wByte;
                int h = hByte == 0 ? 256 : hByte;
                ushort planes = BitConverter.ToUInt16(ico, off + 4);
                ushort bpp = BitConverter.ToUInt16(ico, off + 6);
                uint bytesInRes = BitConverter.ToUInt32(ico, off + 8);
                uint imgOff = BitConverter.ToUInt32(ico, off + 12);
                if (imgOff + bytesInRes > ico.Length) {
                    throw new InvalidDataException("Truncated ICO frame payload.");
                }

                byte[] raw = new byte[bytesInRes];
                Buffer.BlockCopy(ico, (int)imgOff, raw, 0, (int)bytesInRes);

                // Keep 256x256 as PNG; convert smaller PNG frames to standard 32bpp DIBs
                // so Windows Explorer, Taskbar, and LoadIconW render every size cleanly.
                byte[] payload = (IsPng(raw) && w < 256 && h < 256)
                    ? ConvertPngToIconDib(raw, w, h)
                    : raw;

                frames.Add(new IconFrame {
                    WidthByte = w >= 256 ? (byte)0 : (byte)w,
                    HeightByte = h >= 256 ? (byte)0 : (byte)h,
                    Planes = planes == 0 ? (ushort)1 : planes,
                    BitCount = bpp == 0 ? (ushort)32 : bpp,
                    Payload = payload
                });
            }
            return frames;
        }

        private static byte[] BuildGroupIconResource(List<IconFrame> frames, ushort baseIconId) {
            byte[] grp = new byte[6 + frames.Count * 14];
            using (var ms = new MemoryStream(grp))
            using (var bw = new BinaryWriter(ms)) {
                bw.Write((ushort)0);
                bw.Write((ushort)1);
                bw.Write((ushort)frames.Count);
                for (int i = 0; i < frames.Count; i++) {
                    var f = frames[i];
                    bw.Write(f.WidthByte);
                    bw.Write(f.HeightByte);
                    bw.Write((byte)0);
                    bw.Write((byte)0);
                    bw.Write(f.Planes);
                    bw.Write(f.BitCount);
                    bw.Write((uint)f.Payload.Length);
                    bw.Write((ushort)(baseIconId + i));
                }
            }
            return grp;
        }

        public static int EmbedIcon(string exePath, string icoPath, int[] requestedGroupIds, ushort targetLang) {
            // Fail fast with an actionable message if the executable is currently running/locked.
            try {
                using (File.Open(exePath, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
            } catch (IOException ioEx) {
                throw new IOException(
                    "Cannot update PE icon in '" + exePath + "' because it is currently running or locked by another process. Close any open Homura/Firefox windows and retry.",
                    ioEx
                );
            }

            var frames = LoadIcoFrames(icoPath);

            var oldIcons = new List<ExistingResource>();
            var oldGroups = new List<ExistingResource>();
            IntPtr hMod = LoadLibraryExW(exePath, IntPtr.Zero, LOAD_LIBRARY_AS_DATAFILE | LOAD_LIBRARY_AS_IMAGE_RESOURCE);
            if (hMod == IntPtr.Zero) {
                throw new Win32Exception(Marshal.GetLastWin32Error(), "LoadLibraryExW failed for " + exePath);
            }
            try {
                oldIcons = EnumResources(hMod, RT_ICON);
                oldGroups = EnumResources(hMod, RT_GROUP_ICON);
            } finally {
                FreeLibrary(hMod);
            }

            var targetGroups = new SortedSet<int>();
            if (requestedGroupIds != null && requestedGroupIds.Length > 0) {
                foreach (int gid in requestedGroupIds) targetGroups.Add(gid);
            } else {
                foreach (var g in oldGroups) {
                    if (g.IsIntId) targetGroups.Add(g.IntId);
                }
                if (targetGroups.Count == 0) {
                    targetGroups.Add(1);
                    targetGroups.Add(32512);
                }
            }

            IntPtr hUpdate = BeginUpdateResourceW(exePath, false);
            if (hUpdate == IntPtr.Zero) {
                throw new Win32Exception(Marshal.GetLastWin32Error(), "BeginUpdateResourceW failed for " + exePath);
            }

            bool committed = false;
            try {
                foreach (var g in oldGroups) {
                    bool ok = g.IsIntId
                        ? UpdateResourceW(hUpdate, RT_GROUP_ICON, new IntPtr(g.IntId), g.Lang, null, 0)
                        : UpdateResourceW(hUpdate, RT_GROUP_ICON, g.StrName, g.Lang, null, 0);
                    if (!ok) {
                        throw new Win32Exception(Marshal.GetLastWin32Error(), "Failed removing old RT_GROUP_ICON.");
                    }
                }
                foreach (var ic in oldIcons) {
                    bool ok = ic.IsIntId
                        ? UpdateResourceW(hUpdate, RT_ICON, new IntPtr(ic.IntId), ic.Lang, null, 0)
                        : UpdateResourceW(hUpdate, RT_ICON, ic.StrName, ic.Lang, null, 0);
                    if (!ok) {
                        throw new Win32Exception(Marshal.GetLastWin32Error(), "Failed removing old RT_ICON.");
                    }
                }

                const ushort baseIconId = 1;
                for (int i = 0; i < frames.Count; i++) {
                    byte[] payload = frames[i].Payload;
                    if (!UpdateResourceW(hUpdate, RT_ICON, new IntPtr(baseIconId + i), targetLang, payload, (uint)payload.Length)) {
                        throw new Win32Exception(Marshal.GetLastWin32Error(), "Failed writing RT_ICON " + (baseIconId + i));
                    }
                }

                byte[] groupPayload = BuildGroupIconResource(frames, baseIconId);
                foreach (int gid in targetGroups) {
                    if (!UpdateResourceW(hUpdate, RT_GROUP_ICON, new IntPtr(gid), targetLang, groupPayload, (uint)groupPayload.Length)) {
                        throw new Win32Exception(Marshal.GetLastWin32Error(), "Failed writing RT_GROUP_ICON " + gid);
                    }
                }

                if (!EndUpdateResourceW(hUpdate, false)) {
                    int err = Marshal.GetLastWin32Error();
                    throw new Win32Exception(err, "EndUpdateResourceW failed for " + exePath + " (Win32 error " + err + ")");
                }
                committed = true;
            } finally {
                if (!committed) {
                    EndUpdateResourceW(hUpdate, true);
                }
            }

            // Updating .rsrc invalidates/truncates any trailing Authenticode signature.
            // Clear IMAGE_DIRECTORY_ENTRY_SECURITY (DataDir[4]) and refresh PE CheckSum
            // so Windows never sees a dangling out-of-bounds certificate offset.
            StripStaleSecurityDirAndUpdateChecksum(exePath);
            return targetGroups.Count;
        }

        private static void StripStaleSecurityDirAndUpdateChecksum(string exePath) {
            byte[] pe = File.ReadAllBytes(exePath);
            if (pe.Length < 0x40) return;
            int peOff = BitConverter.ToInt32(pe, 0x3C);
            if (peOff <= 0 || peOff + 24 > pe.Length) return;
            if (pe[peOff] != (byte)'P' || pe[peOff + 1] != (byte)'E' || pe[peOff + 2] != 0 || pe[peOff + 3] != 0) return;

            ushort magic = BitConverter.ToUInt16(pe, peOff + 24);
            int checksumOff = peOff + 24 + 64;
            int dataDirOff = peOff + 24 + (magic == 0x20B ? 112 : 96);
            if (dataDirOff + 5 * 8 > pe.Length) return;

            // Zero out DataDir[4] (Certificate Table)
            Array.Clear(pe, dataDirOff + 4 * 8, 8);
            // Zero CheckSum field before computing new PE checksum
            Array.Clear(pe, checksumOff, 4);

            uint sum = 0;
            for (int i = 0; i < pe.Length; i += 2) {
                uint word = (i + 1 < pe.Length)
                    ? (uint)(pe[i] | (pe[i + 1] << 8))
                    : (uint)pe[i];
                sum += word;
                sum = (sum & 0xFFFFu) + (sum >> 16);
            }
            sum = (sum & 0xFFFFu) + (sum >> 16);
            uint finalChecksum = unchecked(sum + (uint)pe.Length);
            byte[] csumBytes = BitConverter.GetBytes(finalChecksum);
            Buffer.BlockCopy(csumBytes, 0, pe, checksumOff, 4);

            File.WriteAllBytes(exePath, pe);
        }
    }
}
"@

Add-Type -TypeDefinition $CSharpSource -ReferencedAssemblies @("System.Drawing")
$updatedGroups = [HomuraPeTools.PeIconEmbedder]::EmbedIcon($ExeFull, $IcoFull, $GroupIds, $LanguageId)
Write-Host "  [pe-icon] Embedded '$IcoFull' into '$ExeFull' ($updatedGroups icon group(s) updated)" -ForegroundColor Cyan
