// SPDX-License-Identifier: GPL-3.0-or-later
#include "driving_dimension.h"
#include "driving_solver.h"
#include <board.h>
#include <board_commit.h>
#include <board_item.h>
#include <footprint.h>
#include <pad.h>
#include <pcb_shape.h>
#include <pcb_dimension.h>
#include <pcb_base_edit_frame.h>
#include <json_common.h>
#include <cmath>
#include <map>
#include <stdexcept>

namespace DIMENSION_LINK
{
namespace
{
constexpr const char* KEY = "dimension-link.v1.";
wxString Key( const PCB_DIMENSION_BASE& dimension )
{ return wxString::FromUTF8( KEY ) + dimension.m_Uuid.AsString(); }

VECTOR2I Rotate( const VECTOR2I& p, double angle )
{
    return VECTOR2I( static_cast<int>( std::llround( p.x*std::cos(angle)-p.y*std::sin(angle) ) ),
                     static_cast<int>( std::llround( p.x*std::sin(angle)+p.y*std::cos(angle) ) ) );
}

nlohmann::json Encode( const ANCHOR& a )
{
    return { {"owner", a.owner.ToStdString()}, {"feature",a.feature.ToStdString()},
             {"offset", {a.offset.x,a.offset.y}} };
}

ANCHOR Decode( const nlohmann::json& value )
{
    ANCHOR a;
    a.owner = wxString::FromUTF8( value.at("owner").get<std::string>() );
    a.feature = wxString::FromUTF8( value.at("feature").get<std::string>() );
    a.offset = VECTOR2I( value.at("offset").at(0).get<int>(), value.at("offset").at(1).get<int>() );
    return a;
}

struct RELATION
{
    PCB_DIMENSION_BASE* dimension;
    ANCHOR a, b;
    int value;
};

BOARD_ITEM* FindOwner( BOARD& board, const wxString& id )
{
    for( BOARD_ITEM* item : board.GetItemSet() )
        if( item->m_Uuid.AsString() == id ) return item;
    return nullptr;
}

bool Resolve( BOARD& board, const ANCHOR& anchor, BOARD_ITEM*& owner,
              VECTOR2I& point, wxString& error )
{
    owner = nullptr;
    if( anchor.owner.IsEmpty() ) { point = anchor.offset; return true; }
    owner = FindOwner( board, anchor.owner );
    if( !owner ) { error = "A driving dimension's referenced object is missing."; return false; }
    if( FOOTPRINT* fp = dynamic_cast<FOOTPRINT*>( owner ) )
    {
        if( !anchor.feature.IsEmpty() )
        {
            for( PAD* pad : fp->Pads() ) if( pad->m_Uuid.AsString() == anchor.feature )
            { point=pad->GetPosition(); return true; }
            error="A driving dimension's referenced pad is missing."; return false;
        }
        point = owner->GetPosition() + Rotate( anchor.offset, -fp->GetOrientation().AsRadians() );
        return true;
    }
    if( !dynamic_cast<PCB_SHAPE*>(owner) )
    { error="This driving dimension references an unsupported object."; return false; }
    point = owner->GetPosition() + anchor.offset;
    return true;
}
}

bool CaptureAnchor( BOARD_ITEM* item, const VECTOR2I& point, bool allowFixed,
                    ANCHOR& anchor, wxString& error )
{
    anchor=ANCHOR{};
    if( !item )
    {
        if( !allowFixed ) { error="Snap the second point to a pad, footprint, or graphic."; return false; }
        anchor.offset=point; return true;
    }
    BOARD_ITEM* owner=item;
    if( FOOTPRINT* fp = item->GetParentFootprint() ) owner=fp;
    if( !dynamic_cast<FOOTPRINT*>(owner) && !dynamic_cast<PCB_SHAPE*>(owner) )
    { error="Snap to a footprint, pad, or graphic. Copper tracks and zones are not moved."; return false; }
    anchor.owner=owner->m_Uuid.AsString();
    if( PAD* pad=dynamic_cast<PAD*>(item) ) anchor.feature=pad->m_Uuid.AsString();
    anchor.offset=point-owner->GetPosition();
    if( FOOTPRINT* fp=dynamic_cast<FOOTPRINT*>(owner) )
        anchor.offset=Rotate(anchor.offset,fp->GetOrientation().AsRadians());
    return true;
}

bool IsDriving( const BOARD& board, const PCB_DIMENSION_BASE& dimension )
{ return board.GetProperties().count( Key(dimension) ) != 0; }

bool Apply( PCB_BASE_EDIT_FRAME* frame, PCB_DIMENSION_BASE* dimension, int distance,
            BOARD_COMMIT& commit, wxString& error, const ANCHOR* newStart, const ANCHOR* newEnd )
{
    BOARD& board=*frame->GetBoard();
    std::vector<RELATION> relations;
    try
    {
        for( BOARD_ITEM* item : board.Drawings() )
        {
            auto* dim=dynamic_cast<PCB_DIMENSION_BASE*>(item);
            if( !dim || !IsDriving(board,*dim) ) continue;
            const auto j=nlohmann::json::parse(board.GetProperties().at(Key(*dim)).ToStdString());
            if(j.at("version").get<int>()!=1)throw std::runtime_error("Unknown driving metadata version");
            relations.push_back({dim,Decode(j.at("a")),Decode(j.at("b")),dim==dimension?distance:dim->GetMeasuredValue()});
        }
        if(newStart && newEnd)relations.push_back({dimension,*newStart,*newEnd,distance});
    }
    catch( const std::exception& )
    { error="Driving-dimension metadata is invalid; no geometry was changed."; return false; }
    if(relations.empty()) { error="Dimension is not a registered driving dimension."; return false; }
    std::vector<NODE> nodes;
    std::vector<BOARD_ITEM*> owners;
    std::vector<EDGE> edges;
    std::map<wxString,int> indices;
    auto nodeFor=[&]( const ANCHOR& anchor, BOARD_ITEM* owner, const VECTOR2I& point )
    {
        const wxString id=owner?anchor.owner:wxString::Format("fixed:%d:%d",point.x,point.y);
        auto existing=indices.find(id);if(existing!=indices.end())return existing->second;
        int index=static_cast<int>(nodes.size());indices[id]=index;
        VECTOR2I position=owner?owner->GetPosition():point;
        nodes.push_back({{position.x/1e6,position.y/1e6},!owner||owner->IsLocked()});
        owners.push_back(owner);return index;
    };
    for(const RELATION& r:relations)
    {
        BOARD_ITEM *aOwner,*bOwner;VECTOR2I a,b;
        if(!Resolve(board,r.a,aOwner,a,error)||!Resolve(board,r.b,bOwner,b,error))return false;
        int ai=nodeFor(r.a,aOwner,a),bi=nodeFor(r.b,bOwner,b);
        edges.push_back({ai,bi,{a.x/1e6-nodes[ai].position.x,a.y/1e6-nodes[ai].position.y},
                             {b.x/1e6-nodes[bi].position.x,b.y/1e6-nodes[bi].position.y},r.value/1e6});
    }
    std::vector<POINT> positions;std::string reason;
    if(!Solve(nodes,edges,positions,reason)){error=wxString::FromUTF8(reason);return false;}
    // Planning above is read-only. Every geometry mutation below belongs to the same native commit.
    for(size_t i=0;i<owners.size();i++)
    {
        BOARD_ITEM* owner=owners[i];if(!owner)continue;
        const VECTOR2I target(static_cast<int>(std::llround(positions[i].x*1e6)),static_cast<int>(std::llround(positions[i].y*1e6)));
        const VECTOR2I delta=target-owner->GetPosition();if(delta==VECTOR2I(0,0))continue;
        commit.Modify(owner);owner->Move(delta);
    }
    for(const RELATION& r:relations)
    {
        BOARD_ITEM *aOwner,*bOwner;VECTOR2I a,b;
        if(!Resolve(board,r.a,aOwner,a,error)||!Resolve(board,r.b,bOwner,b,error))return false;
        if(r.dimension!=dimension || !newStart)commit.Modify(r.dimension);
        r.dimension->SetStart(a);r.dimension->SetEnd(b);r.dimension->SetOverrideTextEnabled(false);r.dimension->Update();
    }
    if(newStart&&newEnd)
    {
        auto properties=board.GetProperties();
        properties[Key(*dimension)]=wxString::FromUTF8(nlohmann::json({{"version",1},{"a",Encode(*newStart)},{"b",Encode(*newEnd)}}).dump());
        board.SetProperties(properties);
    }
    return true;
}
}
