import sys
import time
from datetime import datetime, timezone

import cv2
import requests
from ultralytics import YOLO

if len(sys.argv) < 2:
    print("Usage: python count_video.py path/to/video.mp4")
    sys.exit(1)

video_path = sys.argv[1]
backend_url = "http://localhost:3000/api/counts"

model = YOLO("yolo11n.pt")

# COCO class IDs: person, car, motorcycle, bus, truck
class_names = {
    0: "people",
    2: "vehicles",
    3: "vehicles",
    5: "vehicles",
    7: "vehicles",
}

counts = {"people": 0, "vehicles": 0}
counted_tracks = set()
previous_y = {}

update_interval = 1.0  # Send a heartbeat at least once per second
last_sent_time = 0.0
last_sent_counts = None
session = requests.Session()


def send_counts():
    payload = {
        "camera_id": "entrance-1",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "counts": counts.copy(),
    }

    try:
        response = session.post(backend_url, json=payload, timeout=2)
        response.raise_for_status()
        print("Updated backend:", counts)
        return True
    except requests.RequestException as exc:
        print(f"Could not send counts to Node: {exc}")
        return False


cap = cv2.VideoCapture(video_path)
if not cap.isOpened():
    raise RuntimeError(f"Could not open video: {video_path}")

line_y = None

while True:
    ok, frame = cap.read()
    if not ok:
        break

    height, width = frame.shape[:2]
    if line_y is None:
        line_y = int(height * 0.65)

    result = model.track(
        frame,
        persist=True,
        tracker="bytetrack.yaml",
        classes=list(class_names.keys()),
        verbose=False,
    )[0]

    if result.boxes is not None and result.boxes.id is not None:
        boxes = result.boxes.xyxy.cpu().tolist()
        track_ids = result.boxes.id.int().cpu().tolist()
        class_ids = result.boxes.cls.int().cpu().tolist()

        for box, track_id, class_id in zip(boxes, track_ids, class_ids):
            x1, y1, x2, y2 = box
            center_y = (y1 + y2) / 2

            # Count an object once when it crosses the line downward.
            if (
                track_id not in counted_tracks
                and track_id in previous_y
                and previous_y[track_id] < line_y <= center_y
            ):
                counts[class_names[class_id]] += 1
                counted_tracks.add(track_id)

            previous_y[track_id] = center_y

    now = time.monotonic()
    count_changed = counts != last_sent_counts
    interval_elapsed = now - last_sent_time >= update_interval

    # Send immediately when a count changes; otherwise send periodically.
    if count_changed or interval_elapsed:
        send_counts()
        last_sent_counts = counts.copy()
        last_sent_time = now

    preview = result.plot()
    cv2.line(preview, (0, line_y), (width, line_y), (0, 255, 255), 2)
    cv2.imshow("Counting — press q to stop", preview)

    if cv2.waitKey(1) & 0xFF == ord("q"):
        break

cap.release()
cv2.destroyAllWindows()
session.close()
