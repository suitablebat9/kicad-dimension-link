// SPDX-License-Identifier: GPL-3.0-or-later
#include "driving_solver.h"
#include <cassert>
#include <iostream>
using namespace DIMENSION_LINK;
int main()
{
    std::vector<POINT> p; std::string error;
    std::vector<NODE> nodes{{{80,80},false},{{120,80},false}};
    assert( Solve(nodes,{{0,1,{0,0},{0,0},45}},p,error) );
    assert( p[0].x == 80 && p[0].y == 80 && p[1].x == 125 && p[1].y == 80 );
    assert( nodes[1].position.x == 120 );
    nodes[1].locked=true;
    assert( Solve(nodes,{{0,1,{0,0},{0,0},45}},p,error) );
    assert( p[1].x == 120 && p[0].x == 75 );
    nodes[0].locked=true;
    assert( !Solve(nodes,{{0,1,{0,0},{0,0},45}},p,error) && p.empty() );
    nodes[0].locked=nodes[1].locked=false;
    assert( !Solve(nodes,{{0,1,{0,0},{0,0},45},{0,1,{0,0},{0,0},50}},p,error) );
    assert( !Solve(nodes,{{0,0,{0,0},{0,0},45}},p,error) );
    assert( !Solve(nodes,{{0,8,{0,0},{0,0},45}},p,error) );
    assert( !Solve(nodes,{{0,1,{0,0},{0,0},-1}},p,error) );
    assert( Solve(nodes,{{0,1,{2,0},{-2,0},45}},p,error) );
    assert( p[1].x == 129 );
    for( int sample=1;sample<=30;sample++ )
    {
        nodes={{{0,0},false},{{3,4},false},{{6,8},false}};
        const double length=sample*1.25;
        assert( Solve(nodes,{{0,1,{0,0},{0,0},length},{1,2,{0,0},{0,0},length}},p,error) );
        assert( std::abs(std::hypot(p[1].x-p[0].x,p[1].y-p[0].y)-length)<0.000002 );
        assert( std::abs(std::hypot(p[2].x-p[1].x,p[2].y-p[1].y)-length)<0.000002 );
    }
    nodes={{{0,0},false},{{0,0},false}};
    assert( Solve(nodes,{{0,1,{0,0},{0,0},5}},p,error) && p[1].x==5 );
    nodes={{{0,0},false},{{40,0},false},{{20,35},false}};
    assert( Solve(nodes,{{0,1,{0,0},{0,0},45},{0,2,{0,0},{0,0},40},{1,2,{0,0},{0,0},40}},p,error) );
    assert( std::abs(std::hypot(p[2].x-p[1].x,p[2].y-p[1].y)-40)<0.000002 );
    nodes={{{0,0},false},{{40,0},false},{{100,100},false},{{110,100},false}};
    assert( Solve(nodes,{{0,1,{0,0},{0,0},45},{2,3,{0,0},{0,0},20}},p,error) );
    assert( p[0].x==0 && p[2].x==100 && p[3].x==120 );
    std::cout << "native driving solver: pair, chains, offsets, locks, conflicts, invalid anchors and coincident centers passed\n";
}
