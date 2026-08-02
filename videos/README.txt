PUT YOUR FOUR VIDEO FILES IN THIS FOLDER
=========================================

Name them exactly:

    tl.mp4   ->  Top-Left frame
    tr.mp4   ->  Top-Right frame
    bl.mp4   ->  Bottom-Left frame
    br.mp4   ->  Bottom-Right frame

THUMBNAILS (optional)
---------------------
Put an image here with the SAME name as the video to show it while that frame
is paused (a "cover" image). The app shows the thumbnail whenever the frame is
not playing, and the video when it is.

    tl.png   ->  shown on the Top-Left frame while paused
    tr.png   ->  Top-Right
    bl.png   ->  Bottom-Left
    br.png   ->  Bottom-Right

(.png, .jpg, .jpeg, or .webp all work. No thumbnail = the frame just shows the
video's first frame, or a colored panel if there's no video.)

Format tips
-----------
- Use .mp4 with H.264 video and AAC audio (the most compatible format).
  Almost any video will work; if one does not play, re-export/convert it to
  MP4 (H.264 + AAC). A free converter: https://handbrake.fr
- The video is stretched to fill its picture frame, so for best results use
  clips whose shape roughly matches your real frame.
- Audio is included: the active frame's clip plays with sound.

You do NOT need videos to test the system. Without them, each frame shows a
colored panel (TL/TR/BL/BR) -- handy for calibrating frame positions first.
(If you added a thumbnail image, that shows instead of the colored panel.)

If you want to use different file names or types (e.g. .webm), edit the
"src" values near the top of  js/app.js
