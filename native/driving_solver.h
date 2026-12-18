// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include <algorithm>
#include <cmath>
#include <numeric>
#include <string>
#include <vector>

namespace DIMENSION_LINK
{
struct POINT { double x = 0, y = 0; };
struct NODE { POINT position; bool locked = false; };
struct EDGE { int a, b; POINT offsetA, offsetB; double distance; };

// Units are mm. The first reference in a floating component is its fixed anchor.
// Plans are returned separately; no caller-owned state is changed on failure.
inline bool Solve( const std::vector<NODE>& input, const std::vector<EDGE>& edges,
                   std::vector<POINT>& output, std::string& error )
{
    output.clear();
    auto fail = [&]( const char* message ) { error = message; return false; };
    if( input.size() > 150 || edges.size() > 200 ) return fail( "Constraint limit exceeded." );
    const int count = static_cast<int>( input.size() );
    std::vector<POINT> p;
    std::vector<bool> fixed;
    std::vector<std::vector<int>> links( count );
    for( const NODE& n : input )
    {
        if( !std::isfinite( n.position.x ) || !std::isfinite( n.position.y ) )
            return fail( "Invalid anchor coordinates." );
        p.push_back( n.position ); fixed.push_back( n.locked );
    }
    for( const EDGE& e : edges )
    {
        if( e.a < 0 || e.b < 0 || e.a >= count || e.b >= count || e.a == e.b )
            return fail( "Pick points on separate movable objects." );
        if( !std::isfinite( e.distance ) || e.distance <= 0 || e.distance > 2000 )
            return fail( "Enter a positive distance no larger than 2000 mm." );
        if( !std::isfinite( e.offsetA.x ) || !std::isfinite( e.offsetA.y )
            || !std::isfinite( e.offsetB.x ) || !std::isfinite( e.offsetB.y ) )
            return fail( "Invalid anchor offset." );
        links[e.a].push_back( e.b ); links[e.b].push_back( e.a );
    }
    std::vector<bool> seen( count, false );
    for( const EDGE& edge : edges )
    {
        if( seen[edge.a] ) continue;
        std::vector<int> queue{edge.a}, component;
        bool grounded = false;
        while( !queue.empty() )
        {
            int i = queue.back(); queue.pop_back();
            if( seen[i] ) continue;
            seen[i] = true; component.push_back( i ); grounded |= fixed[i];
            for( int j : links[i] ) queue.push_back( j );
        }
        if( !grounded ) fixed[edge.a] = true;
    }
    std::vector<int> variable( count, -1 ); int variables = 0;
    for( int i = 0; i < count; ++i ) if( !fixed[i] && !links[i].empty() )
    { variable[i] = variables; variables += 2; }
    auto residual = [&]()
    {
        std::vector<double> values;
        for( const EDGE& e : edges ) values.push_back( std::hypot(
                p[e.b].x + e.offsetB.x - p[e.a].x - e.offsetA.x,
                p[e.b].y + e.offsetB.y - p[e.a].y - e.offsetA.y ) - e.distance );
        return values;
    };
    auto score = []( const std::vector<double>& r )
    { double value = 0; for( double v : r ) value += v*v; return value; };
    double lambda = 1e-6;
    for( int iteration = 0; iteration < 150; ++iteration )
    {
        const std::vector<double> r = residual();
        double worst = 0; for( double v : r ) worst = std::max( worst, std::abs( v ) );
        if( worst < 1e-8 || variables == 0 ) break;
        std::vector<std::vector<double>> j( edges.size(), std::vector<double>( variables, 0 ) );
        for( size_t row = 0; row < edges.size(); ++row )
        {
            const EDGE& e = edges[row];
            double dx = p[e.b].x + e.offsetB.x - p[e.a].x - e.offsetA.x;
            double dy = p[e.b].y + e.offsetB.y - p[e.a].y - e.offsetA.y;
            double length = std::hypot( dx, dy );
            double ux = length > 1e-12 ? dx / length : 1;
            double uy = length > 1e-12 ? dy / length : 0;
            if( variable[e.a] >= 0 ) { j[row][variable[e.a]] = -ux; j[row][variable[e.a]+1] = -uy; }
            if( variable[e.b] >= 0 ) { j[row][variable[e.b]] = ux; j[row][variable[e.b]+1] = uy; }
        }
        std::vector<std::vector<double>> a( variables, std::vector<double>( variables+1, 0 ) );
        for( int k = 0; k < variables; ++k )
        {
            a[k][k] = lambda;
            for( size_t row = 0; row < edges.size(); ++row )
            {
                a[k][variables] -= j[row][k] * r[row];
                for( int l = 0; l < variables; ++l ) a[k][l] += j[row][k]*j[row][l];
            }
        }
        for( int k = 0; k < variables; ++k )
        {
            int pivot = k;
            for( int i = k+1; i < variables; ++i )
                if( std::abs( a[i][k] ) > std::abs( a[pivot][k] ) ) pivot = i;
            std::swap( a[k], a[pivot] );
            if( std::abs( a[k][k] ) < 1e-24 ) return fail( "Singular constraint system." );
            double d = a[k][k]; for( int l = k; l <= variables; ++l ) a[k][l] /= d;
            for( int i = 0; i < variables; ++i ) if( i != k )
            { double f = a[i][k]; for( int l = k; l <= variables; ++l ) a[i][l] -= f*a[k][l]; }
        }
        const auto before = p;
        for( int i = 0; i < count; ++i ) if( variable[i] >= 0 )
        { p[i].x += a[variable[i]][variables]; p[i].y += a[variable[i]+1][variables]; }
        if( score( residual() ) >= score( r ) ) { p = before; lambda *= 10; }
        else lambda = std::max( lambda/3, 1e-12 );
    }
    for( POINT& point : p )
    {
        point.x = std::round( point.x*1e6 )/1e6; point.y = std::round( point.y*1e6 )/1e6;
        if( !std::isfinite( point.x ) || !std::isfinite( point.y )
            || std::abs( point.x ) > 2000 || std::abs( point.y ) > 2000 )
            return fail( "Solution outside supported board coordinates." );
    }
    for( double v : residual() ) if( std::abs( v ) > 0.000002 )
        return fail( "Conflicting dimensions or locked objects. No geometry was changed." );
    output = std::move( p ); error.clear(); return true;
}
}
