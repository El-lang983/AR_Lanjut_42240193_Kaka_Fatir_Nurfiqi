using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

[RequireComponent(typeof(ARRaycastManager))]
public class TapToPlaceObject : MonoBehaviour
{
    [Header("Pengaturan Objek Virtual")]
    [Tooltip("Prefab objek 3D yang akan diletakkan di dunia nyata")]
    public GameObject objectToPlace;

    private ARRaycastManager _arRaycastManager;
    private GameObject _spawnedObject;
    private static List<ARRaycastHit> _hits = new List<ARRaycastHit>();

    void Awake()
    {
        _arRaycastManager = GetComponent<ARRaycastManager>();
    }

    void Update()
    {
        if (Input.touchCount == 0)
            return;

        Touch touch = Input.GetTouch(0);

        if (touch.phase == TouchPhase.Began)
        {
            if (_arRaycastManager.Raycast(touch.position, _hits, TrackableType.PlaneWithinPolygon))
            {
                Pose hitPose = _hits[0].pose;

                if (_spawnedObject == null)
                {
                    _spawnedObject = Instantiate(objectToPlace, hitPose.position, hitPose.rotation);
                    Debug.Log("Objek AR berhasil diletakkan pada posisi: " + hitPose.position);
                }
                else
                {
                    _spawnedObject.transform.position = hitPose.position;
                    _spawnedObject.transform.rotation = hitPose.rotation;
                    Debug.Log("Posisi objek AR diperbarui ke: " + hitPose.position);
                }
            }
        }
    }
}