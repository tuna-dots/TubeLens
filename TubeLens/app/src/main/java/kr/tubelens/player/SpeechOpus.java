// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.os.SystemClock;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import java.io.FileDescriptor;
import java.io.IOException;
import java.net.SocketTimeoutException;
import java.nio.ByteBuffer;
import java.util.function.BooleanSupplier;

/** Encodes the speech capture format as an Ogg Opus clip entirely in memory. */
final class SpeechOpus {
    private static final int SAMPLE_RATE = 16_000;
    private static final int BYTES_PER_SAMPLE = 2;
    private static final int PCM_FRAME_BYTES = SAMPLE_RATE * BYTES_PER_SAMPLE / 50;
    private static final int MAX_OGG_BYTES = 1024 * 1024;
    private static final long TIMEOUT_MS = 6_000;
    private static final long POLL_US = 10_000;
    private static final Object INITIALIZATION = new Object();
    private static volatile boolean unavailable;

    private SpeechOpus() {}

    static boolean available() { return !unavailable; }

    static byte[] encode(byte[] pcm, int bitrate, BooleanSupplier valid) throws Exception {
        if (pcm == null || pcm.length < SAMPLE_RATE || pcm.length > SAMPLE_RATE * BYTES_PER_SAMPLE * 9
                || pcm.length % BYTES_PER_SAMPLE != 0 || bitrate <= 0) {
            throw new IllegalArgumentException("Invalid Opus encoder input");
        }
        long deadline = SystemClock.elapsedRealtime() + TIMEOUT_MS;
        requireLive(valid, deadline);

        FileDescriptor file;
        try {
            file = Os.memfd_create("tubelens-speech", OsConstants.MFD_CLOEXEC);
        } catch (ErrnoException error) {
            if (error.errno == OsConstants.ENOSYS || error.errno == OsConstants.EOPNOTSUPP
                    || error.errno == OsConstants.EPERM) unavailable = true;
            throw error;
        } catch (LinkageError error) {
            unavailable = true;
            throw error;
        }
        try (AutoCloseable closeFile = () -> Os.close(file)) {
            encodeToFile(pcm, bitrate, valid, deadline, file);
            requireLive(valid, deadline);
            long size = Os.lseek(file, 0, OsConstants.SEEK_END);
            if (size < 47 || size > MAX_OGG_BYTES) throw new IOException("Invalid Ogg clip size");
            Os.lseek(file, 0, OsConstants.SEEK_SET);
            byte[] result = new byte[(int) size];
            int offset = 0;
            while (offset < result.length) {
                requireLive(valid, deadline);
                int count = Os.read(file, result, offset, result.length - offset);
                if (count <= 0) throw new IOException("Incomplete Ogg clip");
                offset += count;
            }
            requireLive(valid, deadline);
            ByteBuffer header = ByteBuffer.wrap(result);
            if (header.getInt() != 0x4f676753 || header.getLong(28) != 0x4f70757348656164L)
                throw new IOException("Missing Ogg Opus header");
            return result;
        }
    }

    private static void encodeToFile(byte[] pcm, int bitrate, BooleanSupplier valid, long deadline,
                                     FileDescriptor file) throws Exception {
        MediaFormat config = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_OPUS, SAMPLE_RATE, 1);
        config.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
        config.setInteger(MediaFormat.KEY_PCM_ENCODING, AudioFormat.ENCODING_PCM_16BIT);

        MediaCodec codec = startCodec(config, valid, deadline);
        try (AutoCloseable releaseCodec = codec::release) {
            requireLive(valid, deadline);

            MediaMuxer muxer;
            try {
                muxer = new MediaMuxer(file, MediaMuxer.OutputFormat.MUXER_OUTPUT_OGG);
            } catch (IllegalArgumentException | LinkageError unsupported) {
                unavailable = true;
                throw unsupported;
            }
            try (AutoCloseable releaseMuxer = muxer::release) {
                encodeSamples(pcm, valid, deadline, codec, muxer);
                muxer.stop();
            }
        }
    }

    private static MediaCodec startCodec(MediaFormat format, BooleanSupplier valid, long deadline) throws Exception {
        synchronized (INITIALIZATION) {
            requireLive(valid, deadline);
            if (unavailable) throw new IOException("Opus encoding unavailable");
            MediaCodec codec = null;
            boolean started = false;
            try {
                codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_OPUS);
                codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
                codec.start();
                started = true;
                return codec;
            } catch (IOException | IllegalArgumentException | LinkageError unsupported) {
                unavailable = true;
                throw unsupported;
            } finally {
                if (!started && codec != null) codec.release();
            }
        }
    }

    private static void encodeSamples(byte[] pcm, BooleanSupplier valid, long deadline,
                                      MediaCodec codec, MediaMuxer muxer) throws Exception {
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        int position = 0;
        int track = -1;
        int packets = 0;
        boolean inputEnded = false;

        while (true) {
            requireLive(valid, deadline);
            int input = inputEnded ? -1 : codec.dequeueInputBuffer(0);
            if (input >= 0) {
                long timeUs = position / BYTES_PER_SAMPLE * 1_000_000L / SAMPLE_RATE;
                if (position < pcm.length) {
                    ByteBuffer buffer = codec.getInputBuffer(input);
                    if (buffer == null) throw new IOException("Missing Opus input buffer");
                    buffer.clear();
                    int count = Math.min(Math.min(buffer.remaining(), PCM_FRAME_BYTES), pcm.length - position);
                    count -= count % BYTES_PER_SAMPLE;
                    if (count == 0) throw new IOException("Empty Opus input buffer");
                    buffer.put(pcm, position, count);
                    codec.queueInputBuffer(input, 0, count, timeUs, 0);
                    position += count;
                } else {
                    codec.queueInputBuffer(input, 0, 0, timeUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                    inputEnded = true;
                }
            }

            int output = codec.dequeueOutputBuffer(info, input >= 0 ? 0 : POLL_US);
            if (output == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED && track < 0) {
                track = muxer.addTrack(codec.getOutputFormat());
                muxer.start();
            } else if (output >= 0) {
                try {
                    if (info.size > 0 && (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                        ByteBuffer buffer = codec.getOutputBuffer(output);
                        if (track < 0 || buffer == null) throw new IOException("Missing Opus output format or buffer");
                        muxer.writeSampleData(track, buffer, info);
                        packets++;
                    }
                } finally {
                    codec.releaseOutputBuffer(output, false);
                }
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                    if (position != pcm.length || packets == 0) throw new IOException("Incomplete Opus encoding");
                    return;
                }
            }
        }
    }

    private static void requireLive(BooleanSupplier valid, long deadline) throws IOException {
        if (Thread.currentThread().isInterrupted() || !valid.getAsBoolean()) throw new TranslationCancelled();
        if (SystemClock.elapsedRealtime() >= deadline) throw new SocketTimeoutException("Opus encoding timed out");
    }
}
