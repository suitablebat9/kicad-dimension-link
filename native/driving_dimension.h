// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include <math/vector2d.h>
#include <wx/string.h>
class BOARD;
class BOARD_ITEM;
class BOARD_COMMIT;
class PCB_BASE_EDIT_FRAME;
class PCB_DIMENSION_BASE;

namespace DIMENSION_LINK
{
struct ANCHOR
{
    wxString owner;
    wxString feature;
    VECTOR2I offset;
};
bool CaptureAnchor( BOARD_ITEM* item, const VECTOR2I& point, bool allowFixed,
                    ANCHOR& anchor, wxString& error );
bool IsDriving( const BOARD& board, const PCB_DIMENSION_BASE& dimension );
bool Apply( PCB_BASE_EDIT_FRAME* frame, PCB_DIMENSION_BASE* dimension, int distance,
            BOARD_COMMIT& commit, wxString& error,
            const ANCHOR* newStart = nullptr, const ANCHOR* newEnd = nullptr );
}
